"""MAANG Interview Lab - generic Python driver.

Usage: python3 driver.py <cases.json> <solution_dir>

Loads `<solution_dir>/adapter.py` (must define `dispatch(op, args)`), runs every
case in the spec and streams one JSON object per case on stdout, so the parent
process can attribute a timeout to the exact case that hung.

Contract notes for task authors:
  * `dispatch("_reset", {})` is called before every case; implement it to build
    fresh state (ignore the call if your case is stateless).
  * Raise any exception for invalid input; `expectError` matches its text.
"""
import json
import os
import sys
import threading
import time
import traceback
import importlib.util

EPS = 1e-9


def emit(payload):
    sys.stdout.write(json.dumps(payload, default=repr) + "\n")
    sys.stdout.flush()


def load_adapter(solution_dir):
    solution_dir = os.path.abspath(solution_dir)
    sys.path.insert(0, solution_dir)
    path = os.path.join(solution_dir, "adapter.py")
    if not os.path.exists(path):
        raise SystemExit(f"missing adapter.py in {solution_dir}")
    spec = importlib.util.spec_from_file_location("candidate_adapter", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    if not hasattr(module, "dispatch"):
        raise SystemExit("adapter.py must define dispatch(op, args)")
    return module.dispatch


def normalize(value):
    if isinstance(value, bool) or value is None:
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, dict):
        return {str(k): normalize(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [normalize(v) for v in value]
    return value


def deep_equal(expected, actual):
    expected, actual = normalize(expected), normalize(actual)
    if isinstance(expected, bool) or isinstance(actual, bool):
        return type(expected) is type(actual) and expected == actual
    if isinstance(expected, (int, float)) and isinstance(actual, (int, float)):
        if isinstance(expected, int) and isinstance(actual, int):
            return expected == actual
        return abs(float(expected) - float(actual)) <= max(EPS, abs(float(expected)) * 1e-9)
    if type(expected) is not type(actual):
        return False
    if isinstance(expected, dict):
        if set(expected) != set(actual):
            return False
        return all(deep_equal(expected[k], actual[k]) for k in expected)
    if isinstance(expected, list):
        if len(expected) != len(actual):
            return False
        return all(deep_equal(e, a) for e, a in zip(expected, actual))
    return expected == actual


def get_path(value, path):
    """Dotted path lookup: "a.b" / "items.0"."""
    if not path:
        return value
    current = value
    for part in str(path).split("."):
        if isinstance(current, dict):
            current = current.get(part)
        elif isinstance(current, (list, tuple)):
            try:
                current = current[int(part)]
            except (ValueError, IndexError):
                return None
        else:
            return None
    return current


def shape_error(spec, actual):
    """Validate `expectShape` rules against a value. Returns "" when satisfied."""
    if not isinstance(actual, dict):
        return f"expected an object with fields {list(spec)} but got {short(actual)}"
    for key, rule in spec.items():
        if key not in actual:
            return f"missing field {key!r} (expected shape {list(spec)})"
        value = actual[key]
        expected_type = rule.get("type")
        if expected_type and not type_matches(expected_type, value):
            return f"field {key!r} should be {expected_type} but is {short(value)}"
        if "min" in rule and isinstance(value, (int, float)) and not isinstance(value, bool):
            if value < rule["min"]:
                return f"field {key!r} = {value} is below min {rule['min']}"
        if "max" in rule and isinstance(value, (int, float)) and not isinstance(value, bool):
            if value > rule["max"]:
                return f"field {key!r} = {value} is above max {rule['max']}"
        if "oneOf" in rule and not any(deep_equal(value, option) for option in rule["oneOf"]):
            return f"field {key!r} = {short(value)} is not one of {short(rule['oneOf'])}"
        if "equals" in rule and not deep_equal(rule["equals"], value):
            return f"field {key!r} = {short(value)} is not {short(rule['equals'])}"
        if "minLen" in rule and hasattr(value, "__len__") and len(value) < rule["minLen"]:
            return f"field {key!r} is shorter than {rule['minLen']}"
        if "maxLen" in rule and hasattr(value, "__len__") and len(value) > rule["maxLen"]:
            return f"field {key!r} is longer than {rule['maxLen']}"
    return ""


def type_matches(expected, value):
    if expected == "int":
        return isinstance(value, int) and not isinstance(value, bool)
    if expected == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if expected == "bool":
        return isinstance(value, bool)
    if expected == "string":
        return isinstance(value, str)
    if expected == "array":
        return isinstance(value, list)
    if expected == "object":
        return isinstance(value, dict)
    return True


def capture_ref(case, key):
    """expectSameAs / expectDifferentFrom accept "name" or {"name":..,"path":..}."""
    raw = case.get(key)
    if isinstance(raw, dict):
        return raw.get("name") or raw.get("as"), raw.get("path")
    return raw, None


def check(case, actual, captures):
    """Every assertion present on a case/step must hold; the first failure wins."""
    if "expectError" in case:
        return False, f"expected an error containing {case['expectError']!r}, but the call succeeded with {short(actual)}"

    if "expect" in case and not deep_equal(case["expect"], actual):
        return False, f"expected {short(case['expect'])} but got {short(actual)}"

    if "expectShape" in case:
        message = shape_error(case["expectShape"], actual)
        if message:
            return False, message

    if "expectApprox" in case:
        spec = case["expectApprox"]
        target = spec["value"]
        tol = spec.get("tolerance", 0.01)
        if not isinstance(actual, (int, float)) or isinstance(actual, bool):
            return False, f"expected a number near {target} but got {short(actual)}"
        if abs(float(actual) - float(target)) > tol:
            return False, f"expected {target} ± {tol} but got {actual}"

    if "expectSameAs" in case:
        name, path = capture_ref(case, "expectSameAs")
        if name not in captures:
            return False, f"internal: no capture named {name!r}"
        observed = get_path(actual, path)
        if not deep_equal(captures[name], observed):
            return False, f"expected the same value as {name!r} ({short(captures[name])}) but got {short(observed)}"

    if "expectDifferentFrom" in case:
        name, path = capture_ref(case, "expectDifferentFrom")
        if name not in captures:
            return False, f"internal: no capture named {name!r}"
        observed = get_path(actual, path)
        if deep_equal(captures[name], observed):
            return False, f"expected a different value from {name!r} but got the same {short(observed)}"

    if "expectContains" in case and case["expectContains"] not in json.dumps(normalize(actual), default=repr):
        return False, f"expected result to contain {case['expectContains']!r} but got {short(actual)}"

    if "expectAny" in case and not any(deep_equal(option, actual) for option in case["expectAny"]):
        return False, f"expected one of {short(case['expectAny'])} but got {short(actual)}"

    if "expectTrue" in case and not actual:
        return False, f"expected a truthy value but got {short(actual)}"

    return True, ""


def short(value, limit=280):
    try:
        text = json.dumps(normalize(value), default=repr)
    except Exception:
        text = repr(value)
    return text if len(text) <= limit else text[:limit] + "..."


def reset(dispatch):
    try:
        dispatch("_reset", {})
    except Exception:
        pass


def run_step(dispatch, step, captures):
    if step.get("op") is None:
        return True, "", None
    try:
        actual = dispatch(step["op"], step.get("args") or {})
    except Exception as err:
        expected_error = step.get("expectError")
        text = f"{type(err).__name__}: {err}"
        if expected_error is not None and (expected_error == "*" or expected_error in text):
            return True, "", text
        return False, "unexpected exception -> " + text.splitlines()[0][:400], None

    ok, message = check(step, actual, captures)
    capture = step.get("capture")
    if ok and capture:
        name = capture.get("as") if isinstance(capture, dict) else capture
        path = capture.get("path") if isinstance(capture, dict) else None
        captures[name] = get_path(actual, path)
    return ok, message, actual


def substitute(template, index):
    if isinstance(template, str):
        return template.replace("{i}", str(index))
    if isinstance(template, dict):
        return {k: substitute(v, index) for k, v in template.items()}
    if isinstance(template, list):
        return [substitute(v, index) for v in template]
    return template


def run_aggregate(dispatch, case):
    """Statistical assertions over many invocations (hashing, rollout rates)."""
    count = int(case.get("count", 1000))
    op = case["op"]
    template = case.get("args") or {}
    values = []
    for index in range(count):
        args = substitute(template, index)
        try:
            values.append(dispatch(op, args))
        except Exception as err:
            return {"status": "error", "message": f"call {index} raised {type(err).__name__}: {err}"}

    for assertion in case.get("assert") or []:
        path = assertion.get("path", "")
        samples = [get_path(value, path) for value in values]
        if "rate" in assertion:
            target = float(assertion["rate"])
            tolerance = float(assertion.get("tolerance", 0.02))
            truthy = sum(1 for sample in samples if sample)
            observed = truthy / len(samples)
            if abs(observed - target) > tolerance:
                return {
                    "status": "fail",
                    "message": f"{path} rate over {count} calls was {observed:.4f}, expected {target} ± {tolerance}",
                }
        elif "distribution" in assertion:
            bins = int(assertion.get("bins", 10))
            tolerance = float(assertion.get("tolerance", 0.05))
            if bins < 1:
                return {"status": "fail", "message": "distribution assertion needs bins >= 1"}
            counts = [0] * bins
            low = assertion.get("min", 0)
            high = assertion.get("max", 100)
            if high <= low:
                return {"status": "fail", "message": f"distribution needs max ({high}) > min ({low}); use a rate assertion for constant values"}
            width = (high - low) / bins
            for sample in samples:
                if not isinstance(sample, (int, float)) or isinstance(sample, bool):
                    return {"status": "fail", "message": f"{path} is not numeric: {short(sample)}"}
                if not (low <= sample <= high):
                    return {"status": "fail", "message": f"{path} = {sample} outside declared range [{low}, {high}]"}
                bucket = min(bins - 1, int((sample - low) / width))
                counts[bucket] += 1
            expected = len(samples) / bins
            for index, observed in enumerate(counts):
                if abs(observed - expected) > expected * tolerance + max(2.0, expected * 0.02):
                    return {
                        "status": "fail",
                        "message": (
                            f"{path} distribution is skewed: bin {index} of {bins} "
                            f"[{low + index * width:g}-{low + (index + 1) * width:g}) held {observed} of {len(samples)} "
                            f"samples, expected about {expected:.0f} ± {tolerance * 100:.0f}%"
                        ),
                    }
        elif "distinct" in assertion:
            minimum = int(assertion["distinct"])
            unique = len({json.dumps(normalize(sample), default=repr) for sample in samples})
            if unique < minimum:
                return {"status": "fail", "message": f"{path} produced only {unique} distinct values, expected at least {minimum}"}
    return {"status": "pass"}


def run_case(dispatch, case):
    started = time.time()
    reset(dispatch)
    captures = {}
    mode = case.get("mode", "call")
    result = {"id": case["id"], "status": "pass", "durationMs": 0}

    if mode == "steps":
        for index, step in enumerate(case.get("steps") or []):
            ok, message, actual = run_step(dispatch, step, captures)
            if not ok:
                result.update(status="fail", message=f"step {index} ({step.get('op')}): {message}", actual=actual)
                break
    elif mode == "aggregate":
        for step in case.get("setup") or []:
            ok, message, actual = run_step(dispatch, step, captures)
            if not ok:
                result.update(status="fail", message=f"setup ({step.get('op')}): {message}", actual=actual)
                break
        else:
            outcome = run_aggregate(dispatch, case)
            if outcome["status"] != "pass":
                result.update(outcome)
    elif mode == "concurrency":
        for step in case.get("setup") or []:
            ok, message, actual = run_step(dispatch, step, captures)
            if not ok:
                result.update(status="fail", message=f"setup ({step.get('op')}): {message}", actual=actual)
                result["durationMs"] = int((time.time() - started) * 1000)
                return result
        threads = int(case.get("threads", 4))
        iterations = int(case.get("iterations", 10))
        op = case["op"]
        base_args = case.get("args") or {}
        per_thread = bool(case.get("argsPerThread"))
        errors = []
        lock = threading.Lock()
        barrier = threading.Barrier(threads)
        deadline = time.time() + (case.get("timeoutMs", 20000) / 1000.0)

        def worker(index):
            try:
                barrier.wait(timeout=5)
            except Exception:
                pass
            for _ in range(iterations):
                if time.time() > deadline:
                    return
                args = dict(base_args)
                if per_thread:
                    args["thread"] = index
                try:
                    dispatch(op, args)
                except Exception as err:
                    with lock:
                        if len(errors) < 5:
                            errors.append(f"{type(err).__name__}: {err}")

        workers = [threading.Thread(target=worker, args=(i,), daemon=True) for i in range(threads)]
        for worker_thread in workers:
            worker_thread.start()
        for worker_thread in workers:
            worker_thread.join(timeout=max(0.0, deadline - time.time()) + 1)
        stuck = [w for w in workers if w.is_alive()]
        if stuck:
            result.update(status="timeout", message=f"{len(stuck)}/{threads} threads did not finish (deadlock or unbounded blocking)")
        elif errors:
            result.update(status="fail", message="exceptions under concurrency: " + " | ".join(errors[:3]))
        else:
            for index, step in enumerate(case.get("then") or []):
                ok, message, actual = run_step(dispatch, step, captures)
                if not ok:
                    result.update(status="fail", message=f"post-condition step {index}: {message}", actual=actual)
                    break
    else:
        try:
            actual = dispatch(case["op"], case.get("args") or {})
        except Exception as err:
            text = f"{type(err).__name__}: {err}"
            expected_error = case.get("expectError")
            if expected_error is not None and (expected_error == "*" or expected_error in text):
                result.update(status="pass", message=f"raised as expected: {text.splitlines()[0][:200]}")
            else:
                result.update(status="error", message="unexpected exception -> " + text.splitlines()[0][:400],
                              trace=traceback.format_exc()[-1200:])
        else:
            ok, message = check(case, actual, captures)
            if not ok:
                result.update(status="fail", message=message, actual=actual)

    result["durationMs"] = int((time.time() - started) * 1000)
    return result


def main():
    if len(sys.argv) < 3:
        raise SystemExit("usage: driver.py <cases.json> <solution_dir>")
    cases_path, solution_dir = sys.argv[1], sys.argv[2]
    with open(cases_path, "r", encoding="utf-8") as handle:
        spec = json.load(handle)
    try:
        dispatch = load_adapter(solution_dir)
    except SystemExit as err:
        emit({"id": "_load", "status": "compile_error", "message": str(err)})
        return
    except Exception as err:
        emit({"id": "_load", "status": "compile_error",
              "message": f"{type(err).__name__}: {err}", "trace": traceback.format_exc()[-1200:]})
        return

    for case in spec.get("cases", []):
        emit({"id": case["id"], "status": "running"})
        try:
            emit(run_case(dispatch, case))
        except Exception as err:
            emit({"id": case["id"], "status": "error",
                  "message": f"driver failure: {type(err).__name__}: {err}",
                  "trace": traceback.format_exc()[-1200:]})
    emit({"done": True})


if __name__ == "__main__":
    main()
