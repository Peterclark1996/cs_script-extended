/**
 * A parser for Valve's FGD (Forge Game Data) format, as used by Source 2 / CS2.
 *
 * We only extract what the framework needs:
 *  - class kind (PointClass, SolidClass, BaseClass, ...)
 *  - classname
 *  - base() inheritance list
 *  - inputs (name, fgd type, description)
 *  - outputs (name, description)
 *
 * Everything else (helpers, key values, metadata, choices) is skipped with
 * balanced-bracket tracking so the parser stays robust across FGD revisions.
 */

export interface FgdInput {
    name: string
    /** Raw FGD type, e.g. "void", "float", "string", "vector", "api" */
    type: string
    description?: string
}

export interface FgdOutput {
    name: string
    type: string
    description?: string
}

export interface FgdClass {
    kind: string
    name: string
    bases: string[]
    description?: string
    inputs: FgdInput[]
    outputs: FgdOutput[]
    /** True when declared via @OverrideClass */
    isOverride: boolean
}

export interface FgdFile {
    classes: FgdClass[]
    includes: string[]
    excludes: string[]
}

type Token = { kind: "ident"; value: string } | { kind: "string"; value: string } | { kind: "number"; value: string } | { kind: "punct"; value: string }

const isIdentStart = (c: string) => /[A-Za-z_%$]/.test(c)
const isIdentPart = (c: string) => /[A-Za-z0-9_.%$-]/.test(c)

export const tokenize = (source: string): Token[] => {
    const tokens: Token[] = []
    let i = 0
    const n = source.length

    while (i < n) {
        const c = source.charAt(i)

        if (c === " " || c === "\t" || c === "\r" || c === "\n") {
            i++
            continue
        }

        if (c === "/" && source[i + 1] === "/") {
            while (i < n && source[i] !== "\n") i++
            continue
        }

        if (c === '"') {
            let value = ""
            i++
            while (i < n && source[i] !== '"') {
                value += source[i]
                i++
            }
            i++ // closing quote
            tokens.push({ kind: "string", value })
            continue
        }

        if (/[0-9]/.test(c) || (c === "-" && /[0-9.]/.test(source.charAt(i + 1)))) {
            let value = c
            i++
            while (i < n && /[0-9.]/.test(source.charAt(i))) {
                value += source.charAt(i)
                i++
            }
            tokens.push({ kind: "number", value })
            continue
        }

        if (isIdentStart(c)) {
            let value = c
            i++
            while (i < n && isIdentPart(source.charAt(i))) {
                value += source.charAt(i)
                i++
            }
            tokens.push({ kind: "ident", value })
            continue
        }

        tokens.push({ kind: "punct", value: c })
        i++
    }

    return tokens
}

class TokenStream {
    private index = 0
    constructor(private readonly tokens: Token[]) {}

    peek(offset = 0): Token | undefined {
        return this.tokens[this.index + offset]
    }

    next(): Token | undefined {
        return this.tokens[this.index++]
    }

    get done(): boolean {
        return this.index >= this.tokens.length
    }

    /** Consume a string, following '+' concatenations. Returns undefined if next token is not a string. */
    readString(): string | undefined {
        const first = this.peek()
        if (first?.kind !== "string") return undefined
        this.next()
        let value = first.value
        while (this.isPunct("+") && this.peek(1)?.kind === "string") {
            this.next() // +
            const part = this.next()
            if (part?.kind === "string") value += part.value
        }
        return value
    }

    isPunct(value: string, offset = 0): boolean {
        const t = this.peek(offset)
        return t?.kind === "punct" && t.value === value
    }

    isIdent(value?: string, offset = 0): boolean {
        const t = this.peek(offset)
        return t?.kind === "ident" && (value === undefined || t.value === value)
    }

    /** Skip a balanced group starting at the current opening bracket. */
    skipBalanced(): void {
        const open = this.next()
        if (open?.kind !== "punct") return
        const close = { "(": ")", "[": "]", "{": "}" }[open.value]
        if (!close) return
        let depth = 1
        while (depth > 0) {
            const t = this.next()
            if (!t) return
            if (t.kind === "punct") {
                if (t.value === open.value) depth++
                else if (t.value === close) depth--
            }
        }
    }
}

/** Parse the body of a class: `[ ... ]`. Extracts inputs/outputs, skips key values. */
const parseClassBody = (ts: TokenStream, cls: FgdClass): void => {
    if (!ts.isPunct("[")) return
    ts.next() // [

    while (!ts.isPunct("]")) {
        const t = ts.peek()
        if (!t) break

        if (t.kind === "ident" && (t.value === "input" || t.value === "output")) {
            const io = t.value
            ts.next()
            const nameTok = ts.next()
            if (nameTok?.kind !== "ident") continue
            let type = "void"
            if (ts.isPunct("(")) {
                ts.next()
                const typeTok = ts.next()
                if (typeTok && (typeTok.kind === "ident" || typeTok.kind === "string")) type = typeTok.value
                while (!ts.done && !ts.isPunct(")")) ts.next()
                ts.next() // )
            }
            let description: string | undefined
            if (ts.isPunct(":")) {
                ts.next()
                description = ts.readString()
            }
            const entry = { name: nameTok.value, type, description }
            if (io === "input") {
                cls.inputs = cls.inputs.filter(x => x.name !== entry.name)
                cls.inputs.push(entry)
            } else {
                cls.outputs = cls.outputs.filter(x => x.name !== entry.name)
                cls.outputs.push(entry)
            }
            continue
        }

        if (t.kind === "ident") {
            // A key value: name(type) followed by any mix of [..] {..} : value groups, and optional = [ choices ]
            ts.next()
            if (ts.isPunct("(")) ts.skipBalanced()
            // consume trailing decorations
            for (;;) {
                if (ts.isPunct("[") || ts.isPunct("{")) {
                    ts.skipBalanced()
                    continue
                }
                if (ts.isPunct(":")) {
                    ts.next()
                    // optional single value (string/number/ident); may be empty (e.g. `: "Name" : : "desc"`)
                    if (ts.peek()?.kind === "string") ts.readString()
                    else if (ts.peek()?.kind === "number" || (ts.peek()?.kind === "ident" && !ts.isIdent("input") && !ts.isIdent("output"))) ts.next()
                    continue
                }
                if (ts.isPunct("=")) {
                    ts.next()
                    if (ts.isPunct("[") || ts.isPunct("{")) ts.skipBalanced()
                    continue
                }
                break
            }
            continue
        }

        // Anything unexpected: skip it (balanced if a bracket)
        if (t.kind === "punct" && (t.value === "(" || t.value === "[" || t.value === "{")) ts.skipBalanced()
        else ts.next()
    }

    ts.next() // ]
}

/** Parse class helpers between the @Kind and the top-level '='. Captures base(...) names. */
const parseClassHeader = (ts: TokenStream, cls: FgdClass): void => {
    while (!ts.done) {
        if (ts.isPunct("=")) {
            ts.next()
            return
        }
        if (ts.isIdent("base") && ts.isPunct("(", 1)) {
            ts.next() // base
            ts.next() // (
            while (!ts.isPunct(")")) {
                const t = ts.next()
                if (!t) break
                if (t.kind === "ident") cls.bases.push(t.value)
            }
            ts.next() // )
            continue
        }
        if (ts.isPunct("(") || ts.isPunct("[") || ts.isPunct("{")) {
            ts.skipBalanced()
            continue
        }
        ts.next()
    }
}

export const parseFgd = (source: string): FgdFile => {
    const ts = new TokenStream(tokenize(source))
    const file: FgdFile = { classes: [], includes: [], excludes: [] }

    while (!ts.done) {
        if (!ts.isPunct("@")) {
            ts.next()
            continue
        }
        ts.next() // @
        const kindTok = ts.next()
        if (kindTok?.kind !== "ident") continue
        const kind = kindTok.value

        if (kind === "include") {
            const path = ts.readString()
            if (path) file.includes.push(path)
            continue
        }
        if (kind === "exclude") {
            const name = ts.next()
            if (name?.kind === "ident") file.excludes.push(name.value)
            continue
        }
        if (kind === "VisGroupFilter" || kind === "EntityGroup") {
            // @VisGroupFilter { ... } / @EntityGroup "Name" { ... }
            if (ts.peek()?.kind === "string") ts.readString()
            if (ts.isPunct("{")) ts.skipBalanced()
            continue
        }

        // Any class-like declaration: @Kind <helpers> = <name> [: "desc"] [ body ]
        const cls: FgdClass = {
            kind,
            name: "",
            bases: [],
            inputs: [],
            outputs: [],
            isOverride: kind === "OverrideClass"
        }
        parseClassHeader(ts, cls)
        const nameTok = ts.next()
        if (nameTok?.kind !== "ident") continue
        cls.name = nameTok.value

        // optional : "description" (possibly multiple `: value` groups)
        while (ts.isPunct(":")) {
            ts.next()
            const desc = ts.readString()
            if (desc && !cls.description) cls.description = desc
            else if (ts.peek()?.kind === "number") ts.next()
        }

        parseClassBody(ts, cls)
        file.classes.push(cls)
    }

    return file
}
