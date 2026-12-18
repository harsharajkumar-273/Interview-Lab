"""Harness entry point. Keep this thin: it only translates ops to the pipeline."""
from dedup_pipeline import DedupPipeline

_pipeline = DedupPipeline()


def dispatch(op, args):
    global _pipeline

    if op == "_reset":
        _pipeline = DedupPipeline()
        return {"ok": True}

    if op == "set_hash":
        return _pipeline.set_hash(args["strategy"])

    if op == "ingest":
        return _pipeline.ingest(args["id"], args["content"])

    if op == "ingest_batch":
        return _pipeline.ingest_batch(args.get("items"))

    if op == "lookup":
        return _pipeline.lookup(args.get("id"))

    if op == "stats":
        return _pipeline.stats()

    if op == "_audit":
        return _pipeline.audit()

    raise ValueError(f"unknown op: {op}")
