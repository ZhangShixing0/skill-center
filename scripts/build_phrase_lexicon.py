"""Rebuild the offline word groups from the pinned Open Multilingual Wordnet files.

Pass the directory containing wn-data-cmn.tab and LICENSE from SOURCE below.
Only the prebuilt asset is needed to run the dashboard.
"""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
import re

SOURCE = "https://github.com/omwn/omw-data/tree/406bf83b3c507a3d1f26e88252d5d66893fd36bf/wns/cow"
HASHES = {
    "wn-data-cmn.tab": "379fd2e41d3e1395f9f27cf23a39c6181849ffb4020c14a07ed2a4d4dd651122",
    "LICENSE": "81a3cb1f97e120581d67c71424f2de5dd96325d951f991e8a092147a2a4b2321",
}
ASSET = Path(__file__).resolve().parents[1] / "assets/dashboard/assets/cow-synonyms.js"


def verified_text(directory: Path, name: str) -> str:
    raw = (directory / name).read_bytes()
    if sha256(raw).hexdigest() != HASHES[name]:
        raise ValueError(f"Expected the pinned upstream bytes for {name}")
    return raw.decode("utf-8")


def word_groups(source: str) -> list[str]:
    senses = defaultdict(set)
    for line in source.splitlines():
        fields = line.split("\t")
        if len(fields) == 3 and fields[1] == "cmn:lemma" and re.fullmatch(r"[\u3400-\u9fff]{2,8}", fields[2]):
            senses[fields[0]].add(fields[2])
    # Single characters and highly ambiguous words make poor evidence for task recall.
    counts = Counter(word for words in senses.values() for word in words)
    groups = {tuple(sorted(word for word in words if counts[word] <= 3)) for words in senses.values()}
    return [" ".join(group) for group in sorted(groups) if len(group) > 1]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_directory", type=Path)
    directory = parser.parse_args().source_directory
    groups = word_groups(verified_text(directory, "wn-data-cmn.tab"))
    license_text = "\n".join(line.rstrip() for line in verified_text(directory, "LICENSE").splitlines())
    script = ("/*! Derived from Chinese Open Wordnet. Source: " + SOURCE +
              "\nGenerated with scripts/build_phrase_lexicon.py. Each line is one sense.\n\n" + license_text +
              "\n*/\n(function (root) {\n  'use strict';\n  const groups = `" + "\n".join(groups) +
              "`;\n  if (typeof module === 'object' && module.exports) module.exports = groups;\n"
              "  else root.ChineseSynonymGroups = groups;\n})(globalThis);\n")
    ASSET.write_bytes(script.encode("utf-8"))
    print(f"Wrote {len(groups)} synonym groups.")


if __name__ == "__main__":
    main()
