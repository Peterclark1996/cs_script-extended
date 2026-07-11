/**
 * A reader for Valve's binary DMX format ("dmx encoding binary 9"), which is what
 * Source 2 .vmap files are stored in (format "vmap").
 *
 * Reference: the Datamodel format as implemented in Valve's dmxconvert and the
 * open-source datamodel.py from the Blender Source Tools.
 *
 * Layout of a binary v9 file:
 *   "<!-- dmx encoding binary 9 format vmap 40 -->" "\n\0"
 *   int32 prefixElementCount, then per prefix element an attribute block (inline strings)
 *   int32 stringCount, then N null-terminated strings (the string dictionary)
 *   int32 elementCount
 *   per element: int32 typeIndex, int32 nameIndex, byte[16] guid
 *   per element: int32 attributeCount, then per attribute:
 *       int32 nameIndex, uint8 typeId, value
 *
 * Type ids 1..16 are single values, 33..48 the corresponding arrays:
 *   1 Element (int32 element index; -1 = null, -2 = inline uuid string placeholder)
 *   2 Int  3 Float  4 Bool  5 String  6 Binary  7 Time  8 Color
 *   9 Vector2  10 Vector3  11 Vector4  12 QAngle  13 Quaternion  14 Matrix4x4
 *   15 UInt64  16 UInt8
 *
 * To keep parsing of 50MB+ vmaps fast, large numeric arrays and binary blobs are
 * skipped (their bytes are never materialised) - the map analyzer only needs
 * elements, strings and element references.
 */

export type DmxValue = string | number | boolean | number[] | string[] | DmxElement | null | (DmxElement | null)[] | undefined

export interface DmxElement {
    type: string
    name: string
    attributes: Record<string, DmxValue>
}

export interface DmxFile {
    format: string
    formatVersion: number
    encodingVersion: number
    elements: DmxElement[]
}

enum DmxType {
    Element = 1,
    Int = 2,
    Float = 3,
    Bool = 4,
    String = 5,
    Binary = 6,
    Time = 7,
    Color = 8,
    Vector2 = 9,
    Vector3 = 10,
    Vector4 = 11,
    QAngle = 12,
    Quaternion = 13,
    Matrix = 14,
    UInt64 = 15,
    UInt8 = 16
}

const FLOATS_PER_TYPE: Partial<Record<number, number>> = {
    [DmxType.Vector2]: 2,
    [DmxType.Vector3]: 3,
    [DmxType.Vector4]: 4,
    [DmxType.QAngle]: 3,
    [DmxType.Quaternion]: 4,
    [DmxType.Matrix]: 16
}

class Cursor {
    pos = 0
    constructor(readonly buffer: Buffer) {}

    int32(): number {
        const value = this.buffer.readInt32LE(this.pos)
        this.pos += 4
        return value
    }

    uint8(): number {
        return this.buffer.readUInt8(this.pos++)
    }

    float32(): number {
        const value = this.buffer.readFloatLE(this.pos)
        this.pos += 4
        return value
    }

    cstring(): string {
        const end = this.buffer.indexOf(0, this.pos)
        if (end === -1) throw new Error("Unterminated string in DMX file")
        const value = this.buffer.toString("utf8", this.pos, end)
        this.pos = end + 1
        return value
    }

    skip(bytes: number): void {
        this.pos += bytes
    }
}

/** Marker for unresolved element references while parsing. */
class ElementRef {
    constructor(readonly index: number) {}
}

/** Attribute values as they exist mid-parse, before element references are resolved. */
type MutableAttributes = Record<string, DmxValue | ElementRef | (DmxValue | ElementRef)[]>

interface ParsingElement {
    type: string
    name: string
    attributes: MutableAttributes
}

export const parseDmx = (buffer: Buffer): DmxFile => {
    const headerEnd = buffer.indexOf(0)
    if (headerEnd === -1) throw new Error("Not a DMX file (no header terminator)")
    const header = buffer.toString("latin1", 0, headerEnd)
    const match = header.match(/<!--\s*dmx\s+encoding\s+(\w+)\s+(\d+)\s+format\s+(\w+)\s+(\d+)\s*-->/)
    if (!match) throw new Error(`Not a DMX file (bad header: ${header.slice(0, 80)})`)
    const [, encoding, encodingVersionText, format, formatVersionText] = match
    if (encoding === undefined || encodingVersionText === undefined || format === undefined || formatVersionText === undefined) {
        throw new Error(`Not a DMX file (bad header: ${header.slice(0, 80)})`)
    }
    if (encoding !== "binary") throw new Error(`Unsupported DMX encoding "${encoding}" (only binary is supported)`)
    const encodingVersion = Number(encodingVersionText)
    if (encodingVersion !== 9) throw new Error(`Unsupported binary DMX version ${encodingVersion} (only version 9 is supported)`)

    const cursor = new Cursor(buffer)
    cursor.pos = headerEnd + 1 // past the null terminator that ends the header line

    let stringDict: string[] = []

    const readDictString = (): string => {
        const index = cursor.int32()
        if (index < 0) return ""
        const value = stringDict[index]
        if (value === undefined) throw new Error(`String dictionary index ${index} out of range at offset ${cursor.pos - 4}`)
        return value
    }

    const readValue = (typeId: number, fromArray: boolean, inlineStrings: boolean): DmxValue | ElementRef => {
        switch (typeId) {
            case DmxType.Element: {
                const index = cursor.int32()
                if (index === -1) return null
                if (index === -2) {
                    cursor.cstring() // uuid of an element not present in this file
                    return null
                }
                return new ElementRef(index)
            }
            case DmxType.Int:
            case DmxType.Time:
                return cursor.int32()
            case DmxType.Float:
                return cursor.float32()
            case DmxType.Bool:
                return cursor.uint8() !== 0
            case DmxType.String:
                return fromArray || inlineStrings ? cursor.cstring() : readDictString()
            case DmxType.Binary: {
                const length = cursor.int32()
                cursor.skip(length)
                return undefined
            }
            case DmxType.Color: {
                const r = cursor.uint8()
                const g = cursor.uint8()
                const b = cursor.uint8()
                const a = cursor.uint8()
                return [r, g, b, a]
            }
            case DmxType.UInt64: {
                const low = cursor.int32()
                const high = cursor.int32()
                return high * 0x100000000 + (low >>> 0)
            }
            case DmxType.UInt8:
                return cursor.uint8()
            default: {
                const floats = FLOATS_PER_TYPE[typeId]
                if (floats === undefined) throw new Error(`Unknown DMX attribute type ${typeId} at offset ${cursor.pos}`)
                const value: number[] = []
                for (let i = 0; i < floats; i++) value.push(cursor.float32())
                return value
            }
        }
    }

    const readAttributes = (target: MutableAttributes, inlineStrings: boolean): void => {
        const count = cursor.int32()
        for (let i = 0; i < count; i++) {
            const name = inlineStrings ? cursor.cstring() : readDictString()
            const typeId = cursor.uint8()

            if (typeId < 32) {
                target[name] = readValue(typeId, false, inlineStrings)
                continue
            }

            const itemType = typeId - 32
            const length = cursor.int32()

            // Fast-skip large numeric arrays - never materialised.
            const floats = FLOATS_PER_TYPE[itemType]
            if (floats !== undefined) {
                cursor.skip(length * floats * 4)
                continue
            }
            switch (itemType) {
                case DmxType.Int:
                case DmxType.Time:
                case DmxType.Float:
                    cursor.skip(length * 4)
                    continue
                case DmxType.Bool:
                case DmxType.UInt8:
                    cursor.skip(length)
                    continue
                case DmxType.Color:
                    cursor.skip(length * 4)
                    continue
                case DmxType.UInt64:
                    cursor.skip(length * 8)
                    continue
                case DmxType.Binary: {
                    for (let j = 0; j < length; j++) cursor.skip(cursor.int32())
                    continue
                }
            }

            const values: (DmxValue | ElementRef)[] = []
            for (let j = 0; j < length; j++) values.push(readValue(itemType, true, inlineStrings))
            target[name] = values
        }
    }

    // Prefix elements (binary v9+): attribute blocks with inline strings.
    const prefixCount = cursor.int32()
    for (let i = 0; i < prefixCount; i++) {
        const throwaway: MutableAttributes = {}
        readAttributes(throwaway, true)
    }

    // String dictionary
    const stringCount = cursor.int32()
    stringDict = new Array(stringCount)
    for (let i = 0; i < stringCount; i++) stringDict[i] = cursor.cstring()

    // Element headers
    const elementCount = cursor.int32()
    const elements: ParsingElement[] = []
    for (let i = 0; i < elementCount; i++) {
        const type = readDictString()
        const name = readDictString()
        cursor.skip(16) // guid
        elements.push({ type, name, attributes: {} })
    }

    // Element bodies
    for (const element of elements) {
        readAttributes(element.attributes, false)
    }

    // Resolve element references in place. `resolved` narrows ParsingElement to DmxElement:
    // after this loop no ElementRef values remain anywhere in the attribute records.
    const resolved = elements as DmxElement[]
    for (const element of elements) {
        const attributes = element.attributes
        for (const key of Object.keys(attributes)) {
            const value = attributes[key]
            if (value instanceof ElementRef) {
                attributes[key] = resolved[value.index] ?? null
            } else if (Array.isArray(value) && value.some(item => item instanceof ElementRef)) {
                attributes[key] = value.map(item => (item instanceof ElementRef ? (resolved[item.index] ?? null) : item))
            }
        }
    }

    return {
        format,
        formatVersion: Number(formatVersionText),
        encodingVersion,
        elements: resolved
    }
}
