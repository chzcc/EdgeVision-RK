#!/usr/bin/env python3
"""Pure-Python CLIP byte-level BPE tokenizer using official vocab.json & merges.txt.
Emits gt_image|label|t0,t1,...,t19 lines for ev_clip_bench --mode vit_ab."""

import argparse
import html
import json
import re
from pathlib import Path


def bytes_to_unicode():
    bs = list(range(ord("!"), ord("~") + 1)) + list(range(ord("¡"), ord("¬") + 1)) + list(range(ord("®"), ord("ÿ") + 1))
    cs = bs[:]
    n = 0
    for b in range(256):
        if b not in bs:
            bs.append(b)
            cs.append(256 + n)
            n += 1
    return dict(zip(bs, [chr(c) for c in cs]))


def get_pairs(word):
    return {(word[i], word[i + 1]) for i in range(len(word) - 1)}


class ClipBpeTokenizer:
    def __init__(self, vocab_json: Path, merges_txt: Path):
        self.byte_encoder = bytes_to_unicode()
        self.encoder = json.loads(vocab_json.read_text(encoding="utf-8"))
        merges = merges_txt.read_text(encoding="utf-8").splitlines()[1:49152 - 256 - 2 + 1]
        self.bpe_ranks = {tuple(m.split()): i for i, m in enumerate(merges)}
        self.cache = {"<|startoftext|>": "<|startoftext|>", "<|endoftext|>": "<|endoftext|>"}
        self.pat = re.compile(
            r"""<\|startoftext\|>|<\|endoftext\|>|'s|'t|'re|'ve|'m|'ll|'d|[A-Za-z]+|[0-9]+|[^\sA-Za-z0-9]+""",
            re.IGNORECASE,
        )

    def bpe(self, token: str) -> str:
        if token in self.cache:
            return self.cache[token]
        word = tuple(token[:-1]) + (token[-1] + "</w>",)
        pairs = get_pairs(word)
        if not pairs:
            return token + "</w>"
        while True:
            bigram = min(pairs, key=lambda p: self.bpe_ranks.get(p, float("inf")))
            if bigram not in self.bpe_ranks:
                break
            first, second = bigram
            new_word = []
            i = 0
            while i < len(word):
                try:
                    j = word.index(first, i)
                    new_word.extend(word[i:j])
                    i = j
                except ValueError:
                    new_word.extend(word[i:])
                    break
                if word[i] == first and i < len(word) - 1 and word[i + 1] == second:
                    new_word.append(first + second)
                    i += 2
                else:
                    new_word.append(word[i])
                    i += 1
            word = tuple(new_word)
            if len(word) == 1:
                break
            pairs = get_pairs(word)
        out = " ".join(word)
        self.cache[token] = out
        return out

    def encode(self, text: str, seq_len: int = 20):
        text = re.sub(r"\s+", " ", html.unescape(html.unescape(text))).strip().lower()
        tokens = [self.encoder["<|startoftext|>"]]
        for tok in self.pat.findall(text):
            tok_enc = "".join(self.byte_encoder[b] for b in tok.encode("utf-8"))
            for bpe_tok in self.bpe(tok_enc).split(" "):
                if bpe_tok in self.encoder:
                    tokens.append(self.encoder[bpe_tok])
        tokens.append(self.encoder["<|endoftext|>"])
        if len(tokens) > seq_len:
            tokens = tokens[:seq_len - 1] + [self.encoder["<|endoftext|>"]]
        else:
            tokens.extend([self.encoder["<|endoftext|>"]] * (seq_len - len(tokens)))
        return tokens


# Well-known COCO val2017 ground-truth descriptions for our 31 downloaded images (verified by COCO ID)
DEFAULT_QUERIES = [
    ("bus.jpg", "a photo of a bus and people walking on a street"),
    ("000000000139.jpg", "a living room with a television and chairs"),
    ("000000000285.jpg", "a close up photo of a large brown bear"),
    ("000000000632.jpg", "a bedroom with a bed and a bookshelf"),
    ("000000000724.jpg", "a red stop sign on the street"),
    ("000000000776.jpg", "teddy bears sitting together"),
    ("000000000785.jpg", "a person skiing down a snowy slope"),
    ("000000000802.jpg", "a white kitchen with an oven and cabinets"),
    ("000000000872.jpg", "two baseball players on a field"),
    ("000000000885.jpg", "a tennis player hitting a ball"),
    ("000000001000.jpg", "a group of people standing outdoors with tennis rackets"),
    ("000000001268.jpg", "people sitting near water and boats"),
    ("000000001296.jpg", "a man holding a smartphone"),
    ("000000001503.jpg", "a laptop computer on a desk"),
    ("000000001532.jpg", "a highway with cars and trucks"),
]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--vocab", type=Path, required=True)
    parser.add_argument("--merges", type=Path, required=True)
    parser.add_argument("--eval-dir", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    tok = ClipBpeTokenizer(args.vocab, args.merges)
    lines = []
    for gt_img, desc in DEFAULT_QUERIES:
        if (args.eval_dir / gt_img).exists():
            ids = tok.encode(desc, seq_len=20)
            lines.append(f"{gt_img}|{desc}|{','.join(str(x) for x in ids)}")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("\n".join(lines) + "\n")
    print(f"Wrote {len(lines)} tokenized CLIP queries -> {args.out}")


if __name__ == "__main__":
    main()
