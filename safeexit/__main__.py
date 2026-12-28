"""Command line simulator for SafeExit.

Examples
--------
  python -m safeexit
  python -m safeexit --fire S7
  python -m safeexit --fire S6 --smoke S9-S10 --verbose
  python -m safeexit --live --fire S10,S8        (fire breaks out after normal routing)
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .bellman_ford import bellman_ford
from .building import Building
from .router import INF, EvacuationNetwork

DEFAULT_BUILDING = Path(__file__).parent / "buildings" / "office.json"
SX, SY = 4, 1            # characters per grid unit on the ASCII map


def _edge_list(text: str | None) -> list[tuple[str, str]]:
    if not text:
        return []
    out = []
    for item in text.split(","):
        a, b = item.strip().split("-")
        out.append((a.strip(), b.strip()))
    return out


def _node_list(text: str | None) -> list[str]:
    return [t.strip() for t in text.split(",")] if text else []


def render_map(net: EvacuationNetwork) -> str:
    b = net.building
    w = int(max(n.x for n in b.nodes.values()) * SX) + 1
    h = int(max(n.y for n in b.nodes.values()) * SY) + 1
    grid = [[" "] * w for _ in range(h)]

    for e in b.edges:
        na, nb = b.nodes[e.a], b.nodes[e.b]
        key = frozenset((e.a, e.b))
        dead = e.a in net.fire or e.b in net.fire or key in net.blocked
        x1, y1, x2, y2 = int(na.x * SX), int(na.y * SY), int(nb.x * SX), int(nb.y * SY)
        if y1 == y2:
            ch = " " if dead else ("~" if key in net.smoke else "-")
            for x in range(min(x1, x2) + 1, max(x1, x2)):
                grid[y1][x] = ch
        elif x1 == x2:
            ch = " " if dead else ("~" if key in net.smoke else "|")
            for y in range(min(y1, y2) + 1, max(y1, y2)):
                grid[y][x1] = ch

    for nid, n in b.nodes.items():
        x, y = int(n.x * SX), int(n.y * SY)
        if nid in net.fire:
            ch = "X"
        elif n.is_exit:
            ch = "E"
        else:
            route = net.routers[nid].best_route()
            ch = b.direction(nid, route[2])[1] if route and route[2] else "?"
        grid[y][x] = ch
    return "\n".join("    " + "".join(row).rstrip() for row in grid)


def print_table(net: EvacuationNetwork) -> None:
    b = net.building
    print(f"  {'Sign':<6} {'Shows':<14} {'Next hop':<9} {'Exit':<8} {'Dist (m)':>8}  Path")
    print("  " + "-" * 74)
    for nid in b.signs:
        if nid in net.fire:
            print(f"  {nid:<6} {'OUT (fire)':<14}")
            continue
        route = net.routers[nid].best_route()
        if route is None:
            print(f"  {nid:<6} {'NO SAFE EXIT':<14} {'-':<9} {'-':<8} {'-':>8}  shelter in place")
            continue
        exit_id, cost, nh = route
        word, arrow = b.direction(nid, nh)
        path = " > ".join(net.path_from(nid))
        print(f"  {nid:<6} {arrow + ' ' + word:<14} {nh:<9} {exit_id:<8} {cost:>8.1f}  {path}")


def verify(net: EvacuationNetwork) -> bool:
    dist, _ = bellman_ford(net)
    ok = True
    for nid, r in net.routers.items():
        if nid in net.fire:
            continue
        route = r.best_route()
        d_dist = route[1] if route else INF
        if abs(d_dist - dist[nid]) > 1e-6 and not (d_dist == INF and dist[nid] == INF):
            ok = False
            print(f"  MISMATCH at {nid}: distributed={d_dist} centralised={dist[nid]}")
    return ok


def main(argv: list[str] | None = None) -> int:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    p = argparse.ArgumentParser(prog="safeexit", description="Evacuation signs as Bellman-Ford routers")
    p.add_argument("--building", default=str(DEFAULT_BUILDING), help="building JSON file")
    p.add_argument("--fire", help="comma separated nodes on fire, e.g. S7,S3")
    p.add_argument("--smoke", help="comma separated smoky corridors, e.g. S1-S2,S5-S6")
    p.add_argument("--block", help="comma separated blocked corridors, e.g. S8-EXIT_B")
    p.add_argument("--live", action="store_true",
                   help="converge first, then start the hazards and re-converge")
    p.add_argument("--no-poison", action="store_true", help="disable poisoned reverse")
    p.add_argument("--no-loop-guard", action="store_true",
                   help="disable path loop guard (shows count-to-infinity)")
    p.add_argument("--verbose", "-v", action="store_true", help="print every round")
    args = p.parse_args(argv)

    building = Building.load(args.building)
    net = EvacuationNetwork(building, poisoned_reverse=not args.no_poison,
                            loop_guard=not args.no_loop_guard)

    def apply_hazards():
        for n in _node_list(args.fire):
            net.set_fire(n)
        for a, c in _edge_list(args.smoke):
            net.set_smoke(a, c)
        for a, c in _edge_list(args.block):
            net.block(a, c)

    def log_round(n: EvacuationNetwork):
        if args.verbose:
            summary = ", ".join(
                f"{k}:{v[1]:.0f}" if v else f"{k}:inf"
                for k, v in n.routes().items() if k in building.signs
            )
            print(f"  round {n.round:>3}  {summary}")

    print(f"\nSafeExit - {building.name}")
    print(f"  {len(building.signs)} signs, {len(building.exits)} exits, {len(building.edges)} corridors\n")

    if args.live:
        print("Phase 1: normal operation")
        rounds = net.run(on_round=log_round)
        print(f"  converged in {rounds} rounds\n")
        print(render_map(net), "\n")
        print_table(net)
        print("\nPhase 2: hazard reported -> signs re-route")
    apply_hazards()
    if net.fire or net.smoke or net.blocked:
        hz = []
        if net.fire:
            hz.append("fire at " + ", ".join(sorted(net.fire)))
        if net.smoke:
            hz.append("smoke in " + ", ".join("-".join(sorted(s)) for s in net.smoke))
        if net.blocked:
            hz.append("blocked " + ", ".join("-".join(sorted(s)) for s in net.blocked))
        print("  hazards: " + "; ".join(hz))

    msgs_before = net.messages_sent
    rounds = net.run(on_round=log_round)
    print(f"  converged in {rounds} rounds, {net.messages_sent - msgs_before} distance-vector messages\n")
    print(render_map(net), "\n")
    print("  legend: E exit, X fire, arrows = direction shown by sign, ~ smoke, ? no safe exit\n")
    print_table(net)

    ok = verify(net)
    print(f"\n  Check against centralised Bellman-Ford: {'MATCH' if ok else 'MISMATCH'}\n")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
