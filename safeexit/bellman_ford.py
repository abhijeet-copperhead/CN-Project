"""Classic (centralised) Bellman-Ford, used to check the distributed result.

All usable exits are joined to one virtual sink with cost 0, so a single
run gives every node its distance to the *nearest* exit.
"""

from __future__ import annotations

from .router import INF, MAX_COST, EvacuationNetwork


def bellman_ford(net: EvacuationNetwork) -> tuple[dict[str, float], dict[str, str | None]]:
    b = net.building
    dist = {n: INF for n in b.nodes}
    nxt: dict[str, str | None] = {n: None for n in b.nodes}
    for e in b.exits:
        if e not in net.fire:
            dist[e] = 0.0

    # directed edges u -> v with cost c: "from u, walk to v"
    arcs = []
    for e in b.edges:
        c = net.link_cost(e.a, e.b, e.length)
        if c < INF:
            arcs.append((e.a, e.b, c))
            arcs.append((e.b, e.a, c))

    for _ in range(len(b.nodes) - 1):
        updated = False
        for u, v, c in arcs:
            if dist[v] + c < dist[u] - 1e-9:
                dist[u] = dist[v] + c
                nxt[u] = v
                updated = True
        if not updated:
            break

    # Standard negative-cycle check (cannot trigger here: lengths are > 0).
    for u, v, c in arcs:
        if dist[v] + c < dist[u] - 1e-9:
            raise ValueError("negative cycle detected")

    for n in dist:
        if dist[n] >= MAX_COST:
            dist[n] = INF
            nxt[n] = None
    return dist, nxt
