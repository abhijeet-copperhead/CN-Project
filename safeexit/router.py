"""Distributed Bellman-Ford: every sign is a distance-vector router.

Each sign keeps a routing table  exit -> (cost, next_hop)  and periodically
advertises its distance vector to its neighbours. On receiving vectors it
applies the Bellman-Ford equation

        D_x(e) = min over neighbours v of  [ c(x, v) + D_v(e) ]

Hazards change the link costs:
  * a node on fire is unusable: its links cost INF and it stops advertising
  * a smoky corridor costs SMOKE_PENALTY times its length

Loop protection when a route is lost (the count-to-infinity problem):
  * poisoned reverse - never advertise a route back to the hop it came from
  * MAX_COST ceiling - like RIP's "16 hops = infinity"
  * loop guard       - each advertisement carries the path it describes and a
                       sign rejects any route that already passes through it
                       (the path-vector idea). Poisoned reverse alone only
                       stops 2-node loops; the loop guard stops all of them.
"""

from __future__ import annotations

from .building import Building

INF = float("inf")
MAX_COST = 1_000.0       # metres; anything at or above this is unreachable
SMOKE_PENALTY = 5.0      # smoky corridors look 5x longer than they are


class SignRouter:
    def __init__(self, node_id: str, is_exit: bool = False):
        self.id = node_id
        self.is_exit = is_exit
        self.alive = True                       # False when the sign is on fire
        self.links: dict[str, float] = {}       # neighbour -> link cost
        self.heard: dict[str, dict[str, float]] = {}   # neighbour -> its vector
        self.table: dict[str, tuple[float, str | None]] = {}
        self.paths: dict[str, tuple[str, ...]] = {}   # exit -> full path
        self.reset()

    # ------------------------------------------------------------- state
    def reset(self) -> None:
        self.heard.clear()
        self.table = {self.id: (0.0, None)} if (self.is_exit and self.alive) else {}
        self.paths = {self.id: (self.id,)} if self.table else {}

    def set_link(self, neighbour: str, cost: float) -> None:
        self.links[neighbour] = cost

    # ------------------------------------------------------- protocol
    def advertise(self, neighbour: str, poisoned_reverse: bool = True) -> dict:
        """Distance vector sent to one neighbour: exit -> (cost, path).

        Empty if this sign is dead (on fire)."""
        if not self.alive:
            return {}
        vec = {}
        for exit_id, (cost, nh) in self.table.items():
            path = self.paths[exit_id]
            if poisoned_reverse and nh == neighbour:
                vec[exit_id] = (INF, path)      # "don't route back through me"
            else:
                vec[exit_id] = (cost, path)
        return vec

    def receive(self, neighbour: str, vector: dict) -> None:
        self.heard[neighbour] = dict(vector)

    def recompute(self, loop_guard: bool = True) -> bool:
        """Apply the Bellman-Ford equation. Returns True if the table changed."""
        new: dict[str, tuple[float, str | None]] = {}
        paths: dict[str, tuple[str, ...]] = {}
        if self.alive:
            if self.is_exit:
                new[self.id] = (0.0, None)
                paths[self.id] = (self.id,)
            for nbr in sorted(self.heard):
                link = self.links.get(nbr, INF)
                if link >= INF:
                    continue
                for exit_id, (d, path) in self.heard[nbr].items():
                    if exit_id == self.id and self.is_exit:
                        continue
                    if loop_guard and self.id in path:
                        continue                # route would loop through me
                    total = link + d
                    if total >= MAX_COST:
                        continue
                    cur = new.get(exit_id)
                    if cur is None or total < cur[0] - 1e-9:
                        new[exit_id] = (round(total, 6), nbr)
                        paths[exit_id] = (self.id,) + tuple(path)
        changed = new != self.table
        self.table = new
        self.paths = paths
        return changed

    # --------------------------------------------------------- queries
    def best_route(self) -> tuple[str, float, str | None] | None:
        """(exit, cost, next_hop) of the nearest reachable exit, or None."""
        if not self.table:
            return None
        exit_id, (cost, nh) = min(self.table.items(), key=lambda kv: (kv[1][0], kv[0]))
        return exit_id, cost, nh


class EvacuationNetwork:
    """All sign routers of one building, exchanging vectors in rounds."""

    def __init__(self, building: Building, poisoned_reverse: bool = True,
                 loop_guard: bool = True):
        self.building = building
        self.poisoned_reverse = poisoned_reverse
        self.loop_guard = loop_guard
        self.fire: set[str] = set()
        self.smoke: set[frozenset[str]] = set()
        self.blocked: set[frozenset[str]] = set()
        self.routers = {nid: SignRouter(nid, n.is_exit) for nid, n in building.nodes.items()}
        self.round = 0
        self.messages_sent = 0
        self._apply_links()

    # ------------------------------------------------------- hazards
    def link_cost(self, a: str, b: str, length: float) -> float:
        if a in self.fire or b in self.fire:
            return INF
        key = frozenset((a, b))
        if key in self.blocked:
            return INF
        if key in self.smoke:
            return length * SMOKE_PENALTY
        return length

    def _apply_links(self) -> None:
        for r in self.routers.values():
            was_alive = r.alive
            r.alive = r.id not in self.fire
            if was_alive and not r.alive:
                r.reset()
        for e in self.building.edges:
            c = self.link_cost(e.a, e.b, e.length)
            self.routers[e.a].set_link(e.b, c)
            self.routers[e.b].set_link(e.a, c)

    def set_fire(self, *nodes: str) -> None:
        for n in nodes:
            if n not in self.routers:
                raise KeyError(f"unknown node {n!r}")
            self.fire.add(n)
        self._apply_links()

    def set_smoke(self, a: str, b: str) -> None:
        if not self.building.has_edge(a, b):
            raise KeyError(f"no corridor {a}-{b}")
        self.smoke.add(frozenset((a, b)))
        self._apply_links()

    def block(self, a: str, b: str) -> None:
        if not self.building.has_edge(a, b):
            raise KeyError(f"no corridor {a}-{b}")
        self.blocked.add(frozenset((a, b)))
        self._apply_links()

    # ------------------------------------------------------- rounds
    def step(self) -> bool:
        """One synchronous round: everyone advertises, then everyone recomputes."""
        outbox = []
        for r in self.routers.values():
            if not r.alive:
                continue
            for nbr, cost in r.links.items():
                if cost >= INF:
                    continue
                outbox.append((nbr, r.id, r.advertise(nbr, self.poisoned_reverse)))
        for dst, src, vec in outbox:
            self.routers[dst].receive(src, vec)
        self.messages_sent += len(outbox)
        changed = False
        for r in self.routers.values():
            changed |= r.recompute(self.loop_guard)
        self.round += 1
        return changed

    def run(self, max_rounds: int = 500, on_round=None) -> int:
        """Run until no table changes. Returns rounds needed to converge."""
        start = self.round
        while self.round - start < max_rounds:
            changed = self.step()
            if on_round:
                on_round(self)
            if not changed:
                return self.round - start
        return self.round - start

    # ------------------------------------------------------- results
    def routes(self) -> dict[str, tuple[str, float, str | None] | None]:
        return {nid: r.best_route() for nid, r in self.routers.items()}

    def path_from(self, node: str) -> list[str]:
        """Follow next hops from a sign to an exit."""
        path, seen = [node], {node}
        cur = node
        while True:
            route = self.routers[cur].best_route()
            if route is None:
                return path
            _, _, nh = route
            if nh is None:
                return path
            if nh in seen:          # should not happen after convergence
                path.append(nh)
                return path
            path.append(nh)
            seen.add(nh)
            cur = nh
