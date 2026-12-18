import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * MAANG Interview Lab - generic Java driver.
 *
 * Usage: java -cp <classes> Driver <cases.json> <solution_dir>
 *
 * The candidate provides:
 *   public final class Adapter {
 *       public static Object dispatch(String op, Json.J args) { ... }
 *   }
 * plus any other classes in the same directory. Streams one JSON object per
 * case on stdout so a hung case stays attributable.
 */
public final class Driver {

    private static Method dispatch;

    public static void main(String[] argv) throws Exception {
        if (argv.length < 2) {
            System.err.println("usage: Driver <cases.json> <solution_dir>");
            System.exit(2);
        }
        String casesPath = argv[0];
        String solutionDir = argv[1];

        Json.J spec = new Json.J(Json.parse(Files.readString(Paths.get(casesPath), StandardCharsets.UTF_8)));
        List<Object> cases = spec.list("cases");

        try {
            Class<?> adapter = Class.forName("Adapter");
            dispatch = adapter.getMethod("dispatch", String.class, Json.J.class);
        } catch (ClassNotFoundException e) {
            emit(Json.obj("id", "_load", "status", "compile_error", "message", "class Adapter not found in " + solutionDir));
            return;
        } catch (NoSuchMethodException e) {
            emit(Json.obj("id", "_load", "status", "compile_error",
                    "message", "Adapter must declare: public static Object dispatch(String op, Json.J args)"));
            return;
        }

        for (Object caseValue : cases) {
            Json.J testCase = new Json.J(caseValue);
            emit(Json.obj("id", testCase.str("id"), "status", "running"));
            try {
                emit(runCase(testCase));
            } catch (Throwable t) {
                emit(Json.obj("id", testCase.str("id"), "status", "error", "message", "driver failure: " + describe(t)));
            }
        }
        emit(Json.obj("done", Boolean.TRUE));
    }

    // ------------------------------------------------------------------ cases
    private static Map<String, Object> runCase(Json.J testCase) {
        long startedAt = System.currentTimeMillis();
        reset();
        Map<String, Object> captures = new LinkedHashMap<>();
        String mode = testCase.str("mode", "call");
        Map<String, Object> result = Json.obj("id", testCase.str("id"), "status", "pass");

        if ("steps".equals(mode)) {
            List<Object> steps = testCase.list("steps");
            for (int i = 0; i < steps.size(); i++) {
                Json.J step = new Json.J(steps.get(i));
                StepResult outcome = runStep(step, captures);
                if (!outcome.ok) {
                    result.put("status", "fail");
                    result.put("message", "step " + i + " (" + step.str("op") + "): " + outcome.message);
                    result.put("actual", outcome.actual);
                    break;
                }
            }
        } else if ("aggregate".equals(mode)) {
            boolean setupOk = true;
            for (Object stepValue : testCase.list("setup")) {
                Json.J step = new Json.J(stepValue);
                StepResult outcome = runStep(step, captures);
                if (!outcome.ok) {
                    result.put("status", "fail");
                    result.put("message", "setup (" + step.str("op") + "): " + outcome.message);
                    setupOk = false;
                    break;
                }
            }
            if (setupOk) {
                String failure = runAggregate(testCase);
                if (failure != null) {
                    result.put("status", "fail");
                    result.put("message", failure);
                }
            }
        } else if ("concurrency".equals(mode)) {
            boolean setupOk = true;
            for (Object stepValue : testCase.list("setup")) {
                Json.J step = new Json.J(stepValue);
                StepResult outcome = runStep(step, captures);
                if (!outcome.ok) {
                    result.put("status", "fail");
                    result.put("message", "setup (" + step.str("op") + "): " + outcome.message);
                    setupOk = false;
                    break;
                }
            }
            if (!setupOk) {
                result.put("durationMs", System.currentTimeMillis() - startedAt);
                return result;
            }
            String failure = runConcurrent(testCase);
            if (failure != null) {
                result.put("status", failure.startsWith("timeout") ? "timeout" : "fail");
                result.put("message", failure);
            } else {
                List<Object> then = testCase.list("then");
                for (int i = 0; i < then.size(); i++) {
                    Json.J step = new Json.J(then.get(i));
                    StepResult outcome = runStep(step, captures);
                    if (!outcome.ok) {
                        result.put("status", "fail");
                        result.put("message", "post-condition step " + i + ": " + outcome.message);
                        result.put("actual", outcome.actual);
                        break;
                    }
                }
            }
        } else {
            StepResult outcome = runStep(testCase, captures);
            if (!outcome.ok) {
                result.put("status", outcome.error ? "error" : "fail");
                result.put("message", outcome.message);
                result.put("actual", outcome.actual);
            }
        }

        result.put("durationMs", System.currentTimeMillis() - startedAt);
        return result;
    }

    private static String runConcurrent(Json.J testCase) {
        int threads = testCase.asInt("threads", 4);
        int iterations = testCase.asInt("iterations", 10);
        String op = testCase.str("op");
        Json.J baseArgs = testCase.has("args") ? testCase.obj("args") : Json.J.EMPTY;
        boolean perThread = testCase.asBool("argsPerThread", false);
        int timeoutMs = testCase.asInt("timeoutMs", 20000);

        CountDownLatch startGate = new CountDownLatch(1);
        CountDownLatch doneGate = new CountDownLatch(threads);
        List<String> errors = java.util.Collections.synchronizedList(new ArrayList<>());
        ExecutorService pool = Executors.newFixedThreadPool(threads);

        for (int t = 0; t < threads; t++) {
            final int threadIndex = t;
            pool.submit(() -> {
                try {
                    startGate.await();
                    for (int i = 0; i < iterations; i++) {
                        Map<String, Object> args = new LinkedHashMap<>(baseArgs.map());
                        if (perThread) args.put("thread", (long) threadIndex);
                        try {
                            invoke(op, new Json.J(args));
                        } catch (Throwable err) {
                            synchronized (errors) {
                                if (errors.size() < 5) errors.add(describe(err));
                            }
                        }
                    }
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                } finally {
                    doneGate.countDown();
                }
            });
        }

        startGate.countDown();
        boolean finished;
        try {
            finished = doneGate.await(timeoutMs, TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            finished = false;
        }
        pool.shutdownNow();
        if (!finished) return "timeout: workers did not finish within " + timeoutMs + "ms (deadlock or unbounded blocking)";
        if (!errors.isEmpty()) return "exceptions under concurrency: " + String.join(" | ", errors.subList(0, Math.min(3, errors.size())));
        return null;
    }

    private static String runAggregate(Json.J testCase) {
        int count = testCase.asInt("count", 1000);
        String op = testCase.str("op");
        Object args = testCase.has("args") ? testCase.raw("args") : new LinkedHashMap<String, Object>();
        List<Object> samples = new ArrayList<>(count);
        for (int i = 0; i < count; i++) {
            Object instance = substitute(args, i);
            try {
                samples.add(invoke(op, new Json.J(instance)));
            } catch (Throwable err) {
                return "call " + i + " raised " + describe(err);
            }
        }
        for (Object assertionValue : testCase.list("assert")) {
            Json.J assertion = new Json.J(assertionValue);
            String dotted = assertion.str("path", "");
            List<Object> values = new ArrayList<>(samples.size());
            for (Object sample : samples) values.add(pathOf(sample, dotted));

            if (assertion.has("rate")) {
                double target = assertion.asDouble("rate");
                double tolerance = assertion.asDouble("tolerance", 0.02);
                int truthy = 0;
                for (Object value : values) if (truthyValue(value)) truthy++;
                double observed = (double) truthy / values.size();
                if (Math.abs(observed - target) > tolerance) {
                    return String.format("%s rate over %d calls was %.4f, expected %.2f +/- %.2f", dotted, count, observed, target, tolerance);
                }
            } else if (assertion.has("distribution")) {
                int bins = assertion.asInt("bins", 10);
                double tolerance = assertion.asDouble("tolerance", 0.05);
                double low = assertion.asDouble("min", 0);
                double high = assertion.asDouble("max", 100);
                if (bins < 1 || high <= low) {
                    return "distribution assertion needs bins >= 1 and max > min; use a rate assertion for constant values";
                }
                double width = (high - low) / bins;
                int[] counts = new int[bins];
                for (Object value : values) {
                    if (!(value instanceof Number number)) return dotted + " is not numeric: " + shortJson(value);
                    double v = number.doubleValue();
                    if (v < low || v > high) return dotted + " = " + v + " outside declared range [" + low + ", " + high + "]";
                    counts[Math.min(bins - 1, (int) ((v - low) / width))]++;
                }
                double expected = (double) values.size() / bins;
                for (int i = 0; i < bins; i++) {
                    if (Math.abs(counts[i] - expected) > expected * tolerance + Math.max(2.0, expected * 0.02)) {
                        return String.format("%s distribution is skewed: bin %d of %d held %d of %d samples, expected about %.0f",
                                dotted, i, bins, counts[i], values.size(), expected);
                    }
                }
            } else if (assertion.has("distinct")) {
                Set<String> unique = new LinkedHashSet<>();
                for (Object value : values) unique.add(shortJson(value));
                int required = assertion.asInt("distinct");
                if (unique.size() < required) {
                    return dotted + " produced only " + unique.size() + " distinct values, expected at least " + required;
                }
            }
        }
        return null;
    }

    private record StepResult(boolean ok, boolean error, String message, Object actual) {}

    private static StepResult runStep(Json.J step, Map<String, Object> captures) {
        if (!step.has("op")) return new StepResult(true, false, "", null);
        Object actual;
        try {
            actual = invoke(step.str("op"), step.has("args") ? step.obj("args") : Json.J.EMPTY);
        } catch (Throwable err) {
            String text = describe(err);
            String expected = step.str("expectError", null);
            if (expected != null && ("*".equals(expected) || text.contains(expected)))
                return new StepResult(true, false, "raised as expected", text);
            return new StepResult(false, true, "unexpected exception -> " + text, null);
        }
        String failure = check(step, actual, captures);
        if (failure != null) return new StepResult(false, false, failure, actual);
        if (step.has("capture")) {
            Object capture = step.raw("capture");
            String name;
            String dotted = "";
            if (capture instanceof Map<?, ?> map) {
                name = String.valueOf(map.get("as"));
                Object path = map.get("path");
                dotted = path == null ? "" : String.valueOf(path);
            } else {
                name = String.valueOf(capture);
            }
            captures.put(name, pathOf(actual, dotted));
        }
        return new StepResult(true, false, "", actual);
    }

    private static void reset() {
        try {
            invoke("_reset", Json.J.EMPTY);
        } catch (Throwable ignored) {
            /* _reset is optional */
        }
    }

    private static Object invoke(String op, Json.J args) throws Throwable {
        try {
            return dispatch.invoke(null, op, args);
        } catch (InvocationTargetException e) {
            throw e.getTargetException();
        }
    }

    // ------------------------------------------------------------- assertions
    /** Every assertion present on a case/step must hold; the first failure wins. */
    private static String check(Json.J testCase, Object actual, Map<String, Object> captures) {
        if (testCase.has("expectError")) {
            return "expected an error containing " + Json.stringify(testCase.raw("expectError"))
                    + " but the call succeeded with " + shortJson(actual);
        }
        if (testCase.has("expect") && !deepEqual(testCase.raw("expect"), actual)) {
            return "expected " + shortJson(testCase.raw("expect")) + " but got " + shortJson(actual);
        }
        if (testCase.has("expectShape")) {
            String message = shapeError(testCase.obj("expectShape"), actual);
            if (message != null) return message;
        }
        if (testCase.has("expectApprox")) {
            Json.J spec = testCase.obj("expectApprox");
            double target = spec.asDouble("value");
            double tolerance = spec.asDouble("tolerance", 0.01);
            if (!(actual instanceof Number number)) return "expected a number near " + target + " but got " + shortJson(actual);
            if (Math.abs(number.doubleValue() - target) > tolerance) {
                return "expected " + target + " +/- " + tolerance + " but got " + number;
            }
        }
        if (testCase.has("expectSameAs")) {
            Object raw = testCase.raw("expectSameAs");
            String name = raw instanceof Map<?, ?> map ? String.valueOf(map.get("name")) : String.valueOf(raw);
            String dotted = raw instanceof Map<?, ?> map && map.get("path") != null ? String.valueOf(map.get("path")) : "";
            if (!captures.containsKey(name)) return "internal: no capture named " + name;
            Object observed = pathOf(actual, dotted);
            if (!deepEqual(captures.get(name), observed)) {
                return "expected the same value as " + name + " (" + shortJson(captures.get(name)) + ") but got " + shortJson(observed);
            }
        }
        if (testCase.has("expectDifferentFrom")) {
            Object raw = testCase.raw("expectDifferentFrom");
            String name = raw instanceof Map<?, ?> map ? String.valueOf(map.get("name")) : String.valueOf(raw);
            String dotted = raw instanceof Map<?, ?> map && map.get("path") != null ? String.valueOf(map.get("path")) : "";
            if (!captures.containsKey(name)) return "internal: no capture named " + name;
            Object observed = pathOf(actual, dotted);
            if (deepEqual(captures.get(name), observed)) {
                return "expected a different value from " + name + " but got the same " + shortJson(observed);
            }
        }
        if (testCase.has("expectContains") && !Json.stringify(actual).contains(testCase.str("expectContains"))) {
            return "expected result to contain " + testCase.str("expectContains") + " but got " + shortJson(actual);
        }
        if (testCase.has("expectAny")) {
            boolean matched = false;
            for (Object option : testCase.list("expectAny")) if (deepEqual(option, actual)) matched = true;
            if (!matched) return "expected one of " + shortJson(testCase.raw("expectAny")) + " but got " + shortJson(actual);
        }
        if (testCase.has("expectTrue") && !truthyValue(actual)) {
            return "expected a truthy value but got " + shortJson(actual);
        }
        return null;
    }

    private static String shapeError(Json.J spec, Object actual) {
        if (!(actual instanceof Map<?, ?> map)) {
            return "expected an object with fields " + spec.map().keySet() + " but got " + shortJson(actual);
        }
        for (Map.Entry<String, Object> entry : spec.map().entrySet()) {
            String key = entry.getKey();
            if (!map.containsKey(key)) return "missing field \"" + key + "\" (expected shape: " + spec.map().keySet() + ")";
            Object value = map.get(key);
            Object ruleValue = entry.getValue();
            if (!(ruleValue instanceof Map<?, ?> rule)) continue;
            Object type = rule.get("type");
            if (type != null && !typeMatches(String.valueOf(type), value)) {
                return "field \"" + key + "\" should be " + type + " but is " + shortJson(value);
            }
            if (value instanceof Number number) {
                double v = number.doubleValue();
                if (rule.get("min") instanceof Number min && v < min.doubleValue()) return "field \"" + key + "\" = " + v + " is below min " + min;
                if (rule.get("max") instanceof Number max && v > max.doubleValue()) return "field \"" + key + "\" = " + v + " is above max " + max;
            }
            if (rule.get("oneOf") instanceof List<?> options) {
                boolean matched = false;
                for (Object option : options) if (deepEqual(option, value)) matched = true;
                if (!matched) return "field \"" + key + "\" = " + shortJson(value) + " is not one of " + shortJson(options);
            }
            if (rule.containsKey("equals") && !deepEqual(rule.get("equals"), value)) {
                return "field \"" + key + "\" = " + shortJson(value) + " is not " + shortJson(rule.get("equals"));
            }
            int length = value instanceof String text ? text.length()
                    : value instanceof List<?> list ? list.size()
                    : value instanceof Map<?, ?> mapValue ? mapValue.size()
                    : -1;
            if (rule.get("minLen") instanceof Number minLen && length >= 0 && length < minLen.intValue()) {
                return "field \"" + key + "\" is shorter than " + minLen;
            }
            if (rule.get("maxLen") instanceof Number maxLen && length >= 0 && length > maxLen.intValue()) {
                return "field \"" + key + "\" is longer than " + maxLen;
            }
        }
        return null;
    }

    private static boolean typeMatches(String expected, Object value) {
        return switch (expected) {
            case "int" -> value instanceof Long || value instanceof Integer;
            case "number" -> value instanceof Number;
            case "bool" -> value instanceof Boolean;
            case "string" -> value instanceof String;
            case "array" -> value instanceof List;
            case "object" -> value instanceof Map;
            default -> true;
        };
    }

    private static boolean truthyValue(Object value) {
        if (value == null) return false;
        if (value instanceof Boolean b) return b;
        return true;
    }

    private static Object pathOf(Object value, String dotted) {
        if (dotted == null || dotted.isEmpty()) return value;
        Object current = value;
        for (String part : dotted.split("\\.")) {
            if (current instanceof Map<?, ?> map) {
                current = map.get(part);
            } else if (current instanceof List<?> list) {
                try {
                    int index = Integer.parseInt(part);
                    current = index >= 0 && index < list.size() ? list.get(index) : null;
                } catch (NumberFormatException e) {
                    return null;
                }
            } else if (current instanceof Object[] array) {
                try {
                    int index = Integer.parseInt(part);
                    current = index >= 0 && index < array.length ? array[index] : null;
                } catch (NumberFormatException e) {
                    return null;
                }
            } else {
                return null;
            }
        }
        return current;
    }

    private static boolean deepEqual(Object a, Object b) {
        if (a == null || b == null) return a == b;
        if (a instanceof Number x && b instanceof Number y) return Math.abs(x.doubleValue() - y.doubleValue()) <= 1e-9;
        if (a instanceof Boolean || b instanceof Boolean) return a.equals(b);
        if (a instanceof Map<?, ?> ma && b instanceof Map<?, ?> mb) {
            if (ma.size() != mb.size()) return false;
            for (Map.Entry<?, ?> entry : ma.entrySet()) {
                if (!mb.containsKey(entry.getKey())) return false;
                if (!deepEqual(entry.getValue(), mb.get(entry.getKey()))) return false;
            }
            return true;
        }
        if (a instanceof List<?> la && b instanceof List<?> lb) {
            if (la.size() != lb.size()) return false;
            for (int i = 0; i < la.size(); i++) if (!deepEqual(la.get(i), lb.get(i))) return false;
            return true;
        }
        return a.equals(b);
    }

    // ------------------------------------------------------- template expansion
    @SuppressWarnings("unchecked")
    private static Object substitute(Object value, int index) {
        if (value instanceof String text) return text.replace("{i}", String.valueOf(index));
        if (value instanceof List<?> list) {
            List<Object> out = new ArrayList<>(list.size());
            for (Object item : list) out.add(substitute(item, index));
            return out;
        }
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> out = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : ((Map<Object, Object>) map).entrySet()) {
                out.put(String.valueOf(entry.getKey()), substitute(entry.getValue(), index));
            }
            return out;
        }
        return value;
    }

    private static String shortJson(Object value) {
        String text = Json.stringify(value);
        return text.length() <= 280 ? text : text.substring(0, 280) + "...";
    }

    // ------------------------------------------------------------------ output
    private static String describe(Throwable t) {
        String message = t.getMessage() == null ? "" : t.getMessage();
        String text = t.getClass().getSimpleName() + (message.isEmpty() ? "" : ": " + message);
        return text.length() <= 400 ? text : text.substring(0, 400);
    }

    private static void emit(Map<String, Object> payload) {
        System.out.println(Json.stringify(payload));
        System.out.flush();
    }
}
