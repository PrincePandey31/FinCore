"""Trusted local NDJSON file CLI; never expose arbitrary server file paths through HTTP."""
import argparse
import json
from pathlib import Path
from collections.abc import Iterator
from .models import FlowInput
from .calculations import summarize, Flow


def iter_flows(path: Path) -> Iterator[Flow]:
    with path.open('rb') as source:
        line_no = 0
        while line := source.readline(1025):
            line_no += 1
            if len(line) > 1024:
                raise ValueError(f'Line {line_no} exceeds 1024 bytes')
            if line_no > 1_000_000:
                raise ValueError('Maximum one million input lines')
            try:
                yield FlowInput.model_validate_json(line).model_dump()
            except ValueError as exc:
                raise ValueError(f'Invalid record at line {line_no}') from exc


def main():
    parser = argparse.ArgumentParser(description='Summarize synthetic INR wallet entries from NDJSON')
    parser.add_argument('path', type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(summarize(iter_flows(args.path))))
    except (ValueError, OSError) as exc:
        parser.exit(2, f'{exc}\n')


if __name__ == '__main__':
    main()
