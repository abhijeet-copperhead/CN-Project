"""Building floor plan: signs, exits and the corridors between them."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path

# Metres per grid unit, used when an edge has no explicit length.
METRES_PER_UNIT = 5.0


@dataclass
class Node:
    id: str
    kind: str            # "sign" or "exit"
    x: float
    y: float
    label: str = ""

    @property
    def is_exit(self) -> bool:
        return self.kind == "exit"


@dataclass
class Edge:
    a: str
    b: str
    length: float        # metres


@dataclass
class Building:
    name: str
    nodes: dict[str, Node] = field(default_factory=dict)
    edges: list[Edge] = field(default_factory=list)

    # ------------------------------------------------------------------ load
    @classmethod
    def from_dict(cls, data: dict) -> "Building":
        b = cls(name=data.get("name", "Building"))
        for n in data["nodes"]:
            node = Node(
                id=n["id"],
                kind=n.get("type", "sign"),
                x=float(n["pos"][0]),
                y=float(n["pos"][1]),
                label=n.get("label", ""),
            )
            if node.id in b.nodes:
                raise ValueError(f"duplicate node id {node.id!r}")
            b.nodes[node.id] = node
        for e in data["edges"]:
            a, c = e[0], e[1]
            for end in (a, c):
                if end not in b.nodes:
                    raise ValueError(f"edge refers to unknown node {end!r}")
            length = float(e[2]) if len(e) > 2 else b._euclid(a, c)
            if length <= 0:
                raise ValueError(f"edge {a}-{c} must have a positive length")
            b.edges.append(Edge(a, c, length))
        return b

    @classmethod
    def load(cls, path: str | Path) -> "Building":
        with open(path, encoding="utf-8") as fh:
            return cls.from_dict(json.load(fh))

    # --------------------------------------------------------------- helpers
    def _euclid(self, a: str, b: str) -> float:
        na, nb = self.nodes[a], self.nodes[b]
        return round(math.hypot(na.x - nb.x, na.y - nb.y) * METRES_PER_UNIT, 2)

    @property
    def exits(self) -> list[str]:
        return [n.id for n in self.nodes.values() if n.is_exit]

    @property
    def signs(self) -> list[str]:
        return [n.id for n in self.nodes.values() if not n.is_exit]

    def neighbours(self, node_id: str) -> list[tuple[str, float]]:
        out = []
        for e in self.edges:
            if e.a == node_id:
                out.append((e.b, e.length))
            elif e.b == node_id:
                out.append((e.a, e.length))
        return out

    def has_edge(self, a: str, b: str) -> bool:
        return any({e.a, e.b} == {a, b} for e in self.edges)

    def direction(self, src: str, dst: str) -> tuple[str, str]:
        """Compass word and arrow for the corridor from src towards dst.

        Grid y grows downwards (row numbers), so negative dy is North.
        """
        a, b = self.nodes[src], self.nodes[dst]
        dx, dy = b.x - a.x, b.y - a.y
        angle = math.degrees(math.atan2(-dy, dx)) % 360
        sectors = [
            ("East", "→"), ("North-East", "↗"), ("North", "↑"),
            ("North-West", "↖"), ("West", "←"), ("South-West", "↙"),
            ("South", "↓"), ("South-East", "↘"),
        ]
        return sectors[int(((angle + 22.5) % 360) // 45)]
