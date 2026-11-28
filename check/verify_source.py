"""Check published conversation evidence against the original week05.zip (stdlib only)."""

import argparse
import json
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
from zipfile import ZipFile, BadZipFile

RUN = "week05/5-2/demo/_smoke/runs/19c66360798141c78f2fc208d983138e/"
DATA = Path(__file__).resolve().parents[1] / "deliverables/frontend/data.js"
EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


def same(field, actual, expected):
    if actual != expected:
        raise ValueError(f"{field} differs from source")


def millis(stamp):
    instant = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    if instant.tzinfo is None:
        raise ValueError("Timestamp missing timezone")
    return (instant - EPOCH) // timedelta(milliseconds=1)


def published_run():
    prefix = "window.TRACES = "
    text = DATA.read_text(encoding="utf-8-sig").strip()
    if not text.startswith(prefix) or not text.endswith(";"):
        raise ValueError("Invalid sample data wrapper")
    runs = json.loads(text[len(prefix):-1])
    matches = [run for run in runs if run["id"] == "order-review"]
    same("course sample count", len(matches), 1)
    return matches[0]


def message_text(message):
    return "\n".join(part["text"] for part in message["content"] if part["type"] == "text").strip()


def verify(archive):
    sample = published_run()
    with ZipFile(archive) as z:
        events = [json.loads(line) for line in z.read(RUN + "events.jsonl").splitlines() if line.strip()]
        answer = z.read(RUN + "answer.txt").decode().strip()
        metadata = json.loads(z.read(RUN + "run.json"))
    same("exit code", metadata["exit_code"], 0)
    same("settled", events[-1], {"type": "agent_settled", "aborted": False})
    turns = []
    active = None
    user = None
    tools = {}
    requests = {}
    for event in events:
        kind = event["type"]
        if kind == "turn_start":
            same("no overlapping turns", active, None)
            active = []
            turns.append(active)
        elif kind == "turn_end":
            if active is None:
                raise ValueError("Unpaired turn end")
            active = None
        elif kind == "tool_execution_start":
            key = event["toolCallId"]
            if key in tools or key not in requests:
                raise ValueError("Tool start has no unique model request")
            same("requested tool", requests[key]["name"], event["toolName"])
            same("requested arguments", requests[key]["arguments"], event["args"])
            tools[key] = {"start": event}
        elif kind == "tool_execution_end":
            slot = tools[event["toolCallId"]]
            if "end" in slot:
                raise ValueError("Repeated tool end")
            same("tool end name", event["toolName"], slot["start"]["toolName"])
            slot["end"] = event
        elif kind == "message_end":
            msg = event["message"]
            if msg["role"] == "user":
                same("single user request", user, None)
                user = msg
            if msg["role"] not in ("assistant", "toolResult"):
                continue
            if active is None:
                raise ValueError("Call outside turn")
            if msg["role"] == "assistant":
                for part in msg["content"]:
                    if part["type"] == "toolCall":
                        if part["id"] in requests:
                            raise ValueError("Duplicate request ID")
                        requests[part["id"]] = part
                active.append(("model", msg["model"], msg["timestamp"],
                               msg["durationMs"], msg))
            else:
                slot = tools[msg["toolCallId"]]
                if "result" in slot:
                    raise ValueError("Repeated tool result")
                slot["result"] = msg
                end = slot["end"]
                same("tool result name", msg["toolName"], end["toolName"])
                same("tool result content", msg["content"], end["result"]["content"])
                same("tool latency", msg["durationMs"], end["durationMs"])
                active.append(("tool", msg["toolName"], msg["timestamp"] - end["durationMs"],
                               end["durationMs"], slot))
    same("closed final turn", active, None)
    same("requested and executed tool IDs", set(requests), set(tools))
    for slot in tools.values():
        same("complete tool evidence", set(slot), {"start", "end", "result"})
    if user is None:
        raise ValueError("Missing user request")
    same("question", sample["question"], message_text(user))
    same("answer", sample["answer"], answer)
    same("conversation start", millis(sample["start"]), user["timestamp"])
    same("turn count", len(sample["turns"]), len(turns))
    last = turns[-1][-1]
    same("final call type", last[0], "model")
    same("completed final message", last[4]["stopReason"], "stop")
    same("final message text", message_text(last[4]), answer)
    same("conversation end", millis(sample["end"]), last[2] + last[3])
    for number, (shown, observed) in enumerate(zip(sample["turns"], turns), 1):
        same(f"turn {number} call count", len(shown["calls"]), len(observed))
        for call, (kind, name, start, duration, record) in zip(shown["calls"], observed):
            same("type", call["type"], kind)
            same("name", call["name"], name)
            same("call start", millis(call["start"]), start)
            same("call end", millis(call["end"]), start + duration)
            if kind == "tool":
                original_path = Path(record["start"]["args"]["path"]).as_posix()
                if not original_path.endswith("/" + call["input"]):
                    raise ValueError("Published tool path is not a relative suffix of the original")
                same("tool output", call["output"], message_text(record["result"]))
            elif record["stopReason"] == "stop":
                same("model answer", call["output"], answer)
            else:
                same("first model input", call["input"], sample["question"])
            print(f"  turn {number}  {name}  {duration} ms")
    elapsed = last[2] + last[3] - user["timestamp"]
    print(f"PASS  {len(turns)} turns  {sum(map(len, turns))} calls  {elapsed} ms")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="path to the original week05.zip")
    try:
        verify(parser.parse_args().archive)
    except (OSError, BadZipFile, KeyError, ValueError, IndexError) as exc:
        sys.exit(f"FAIL: {exc}")
