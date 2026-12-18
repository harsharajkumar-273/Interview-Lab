import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Dependency-free JSON support for the Interview Lab Java harness.
 *
 * Values are plain Java objects: null, Boolean, Long, Double, String,
 * List&lt;Object&gt;, Map&lt;String,Object&gt;. Return those from your adapter and the
 * driver serialises them; read incoming arguments through {@link J}.
 */
public final class Json {

    private Json() {}

    // ---------------------------------------------------------------- parse
    public static Object parse(String text) {
        Parser parser = new Parser(text);
        Object value = parser.readValue();
        parser.skipWhitespace();
        return value;
    }

    // ------------------------------------------------------------ stringify
    public static String stringify(Object value) {
        StringBuilder out = new StringBuilder();
        write(value, out);
        return out.toString();
    }

    @SuppressWarnings("unchecked")
    private static void write(Object value, StringBuilder out) {
        if (value == null) {
            out.append("null");
        } else if (value instanceof String s) {
            writeString(s, out);
        } else if (value instanceof Boolean b) {
            out.append(b ? "true" : "false");
        } else if (value instanceof Character c) {
            writeString(String.valueOf(c), out);
        } else if (value instanceof Double || value instanceof Float) {
            double d = ((Number) value).doubleValue();
            if (Double.isNaN(d) || Double.isInfinite(d)) out.append("null");
            else if (d == Math.rint(d) && Math.abs(d) < 1e15) out.append((long) d);
            else out.append(trimDouble(d));
        } else if (value instanceof Number n) {
            out.append(n);
        } else if (value instanceof Map<?, ?> map) {
            out.append('{');
            boolean first = true;
            for (Map.Entry<?, ?> entry : ((Map<Object, Object>) map).entrySet()) {
                if (!first) out.append(',');
                first = false;
                writeString(String.valueOf(entry.getKey()), out);
                out.append(':');
                write(entry.getValue(), out);
            }
            out.append('}');
        } else if (value instanceof Iterable<?> iterable) {
            out.append('[');
            boolean first = true;
            for (Object item : iterable) {
                if (!first) out.append(',');
                first = false;
                write(item, out);
            }
            out.append(']');
        } else if (value.getClass().isArray()) {
            out.append('[');
            int length = java.lang.reflect.Array.getLength(value);
            for (int i = 0; i < length; i++) {
                if (i > 0) out.append(',');
                write(java.lang.reflect.Array.get(value, i), out);
            }
            out.append(']');
        } else if (value instanceof Enum<?> e) {
            writeString(e.name(), out);
        } else {
            writeString(String.valueOf(value), out);
        }
    }

    private static String trimDouble(double d) {
        String s = String.valueOf(d);
        return s;
    }

    private static void writeString(String s, StringBuilder out) {
        out.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                case '\b' -> out.append("\\b");
                case '\f' -> out.append("\\f");
                default -> {
                    if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
                }
            }
        }
        out.append('"');
    }

    // ------------------------------------------------------------- builders
    public static Map<String, Object> obj(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i + 1 < pairs.length; i += 2) {
            map.put(String.valueOf(pairs[i]), pairs[i + 1]);
        }
        return map;
    }

    public static List<Object> arr(Object... items) {
        List<Object> list = new ArrayList<>();
        for (Object item : items) list.add(item);
        return list;
    }

    /** Typed read-only view over an argument object. */
    public static final class J {
        public static final J EMPTY = new J(new LinkedHashMap<>());

        private final Map<String, Object> map;

        @SuppressWarnings("unchecked")
        public J(Object value) {
            if (value instanceof Map<?, ?> m) this.map = (Map<String, Object>) m;
            else if (value == null) this.map = new LinkedHashMap<>();
            else throw new IllegalArgumentException("expected a JSON object but got " + value.getClass().getSimpleName());
        }

        public Map<String, Object> map() {
            return map;
        }

        public boolean has(String key) {
            return map.containsKey(key) && map.get(key) != null;
        }

        public Object raw(String key) {
            return map.get(key);
        }

        public String str(String key) {
            Object v = map.get(key);
            if (v == null) throw new IllegalArgumentException("missing required field: " + key);
            return String.valueOf(v);
        }

        public String str(String key, String fallback) {
            Object v = map.get(key);
            return v == null ? fallback : String.valueOf(v);
        }

        public long asLong(String key) {
            Object v = map.get(key);
            if (v instanceof Number n) return n.longValue();
            if (v instanceof String s) return Long.parseLong(s.trim());
            throw new IllegalArgumentException("field " + key + " is not a number: " + v);
        }

        public long asLong(String key, long fallback) {
            Object v = map.get(key);
            return v == null ? fallback : asLong(key);
        }

        public int asInt(String key) {
            return (int) asLong(key);
        }

        public int asInt(String key, int fallback) {
            Object v = map.get(key);
            return v == null ? fallback : (int) asLong(key);
        }

        public double asDouble(String key) {
            Object v = map.get(key);
            if (v instanceof Number n) return n.doubleValue();
            if (v instanceof String s) return Double.parseDouble(s.trim());
            throw new IllegalArgumentException("field " + key + " is not a number: " + v);
        }

        public double asDouble(String key, double fallback) {
            Object v = map.get(key);
            return v == null ? fallback : asDouble(key);
        }

        public boolean asBool(String key) {
            Object v = map.get(key);
            if (v instanceof Boolean b) return b;
            if (v instanceof String s) return Boolean.parseBoolean(s);
            throw new IllegalArgumentException("field " + key + " is not a boolean: " + v);
        }

        public boolean asBool(String key, boolean fallback) {
            Object v = map.get(key);
            return v == null ? fallback : asBool(key);
        }

        @SuppressWarnings("unchecked")
        public List<Object> list(String key) {
            Object v = map.get(key);
            if (v instanceof List<?> l) return (List<Object>) l;
            if (v == null) return new ArrayList<>();
            throw new IllegalArgumentException("field " + key + " is not an array: " + v);
        }

        public J obj(String key) {
            return new J(map.get(key));
        }

        @Override
        public String toString() {
            return stringify(map);
        }
    }

    // --------------------------------------------------------------- parser
    private static final class Parser {
        private final String src;
        private int pos;

        Parser(String src) {
            this.src = src == null ? "" : src;
        }

        Object readValue() {
            skipWhitespace();
            if (pos >= src.length()) throw new IllegalArgumentException("unexpected end of JSON");
            char c = src.charAt(pos);
            return switch (c) {
                case '{' -> readObject();
                case '[' -> readArray();
                case '"' -> readString();
                case 't' -> readLiteral("true", Boolean.TRUE);
                case 'f' -> readLiteral("false", Boolean.FALSE);
                case 'n' -> readLiteral("null", null);
                default -> readNumber();
            };
        }

        private Object readLiteral(String literal, Object value) {
            if (!src.startsWith(literal, pos)) throw new IllegalArgumentException("invalid JSON literal at " + pos);
            pos += literal.length();
            return value;
        }

        private Map<String, Object> readObject() {
            Map<String, Object> map = new LinkedHashMap<>();
            expect('{');
            skipWhitespace();
            if (peek() == '}') {
                pos++;
                return map;
            }
            while (true) {
                skipWhitespace();
                String key = readString();
                skipWhitespace();
                expect(':');
                map.put(key, readValue());
                skipWhitespace();
                char c = next();
                if (c == '}') return map;
                if (c != ',') throw new IllegalArgumentException("expected , or } at " + pos);
            }
        }

        private List<Object> readArray() {
            List<Object> list = new ArrayList<>();
            expect('[');
            skipWhitespace();
            if (peek() == ']') {
                pos++;
                return list;
            }
            while (true) {
                list.add(readValue());
                skipWhitespace();
                char c = next();
                if (c == ']') return list;
                if (c != ',') throw new IllegalArgumentException("expected , or ] at " + pos);
            }
        }

        private String readString() {
            expect('"');
            StringBuilder out = new StringBuilder();
            while (pos < src.length()) {
                char c = src.charAt(pos++);
                if (c == '"') return out.toString();
                if (c != '\\') {
                    out.append(c);
                    continue;
                }
                char esc = src.charAt(pos++);
                switch (esc) {
                    case '"' -> out.append('"');
                    case '\\' -> out.append('\\');
                    case '/' -> out.append('/');
                    case 'b' -> out.append('\b');
                    case 'f' -> out.append('\f');
                    case 'n' -> out.append('\n');
                    case 'r' -> out.append('\r');
                    case 't' -> out.append('\t');
                    case 'u' -> {
                        out.append((char) Integer.parseInt(src.substring(pos, pos + 4), 16));
                        pos += 4;
                    }
                    default -> throw new IllegalArgumentException("bad escape \\" + esc);
                }
            }
            throw new IllegalArgumentException("unterminated string");
        }

        private Object readNumber() {
            int start = pos;
            while (pos < src.length() && "-+.eE0123456789".indexOf(src.charAt(pos)) >= 0) pos++;
            String token = src.substring(start, pos);
            if (token.isEmpty()) throw new IllegalArgumentException("invalid number at " + start);
            if (token.contains(".") || token.contains("e") || token.contains("E")) {
                return Double.parseDouble(token);
            }
            return Long.parseLong(token);
        }

        private char peek() {
            return pos < src.length() ? src.charAt(pos) : '\0';
        }

        private char next() {
            if (pos >= src.length()) throw new IllegalArgumentException("unexpected end of JSON");
            return src.charAt(pos++);
        }

        private void expect(char c) {
            skipWhitespace();
            if (next() != c) throw new IllegalArgumentException("expected " + c + " at " + (pos - 1));
        }

        void skipWhitespace() {
            while (pos < src.length() && Character.isWhitespace(src.charAt(pos))) pos++;
        }
    }
}
