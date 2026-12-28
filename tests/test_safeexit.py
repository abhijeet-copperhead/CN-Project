import itertools
import random
import unittest
from pathlib import Path

from safeexit import INF, Building, EvacuationNetwork, bellman_ford

OFFICE = Path(__file__).resolve().parent.parent / "safeexit" / "buildings" / "office.json"


def converge(net):
    net.run()
    return net


def assert_matches_central(tc, net):
    dist, _ = bellman_ford(net)
    for nid, r in net.routers.items():
        if nid in net.fire:
            continue
        route = r.best_route()
        got = route[1] if route else INF
        tc.assertAlmostEqual(got, dist[nid], msg=f"node {nid}") if got < INF \
            else tc.assertEqual(dist[nid], INF, msg=f"node {nid}")


class SafeExitTests(unittest.TestCase):
    def setUp(self):
        self.b = Building.load(OFFICE)

    def test_normal_routes(self):
        net = converge(EvacuationNetwork(self.b))
        self.assertEqual(net.routers["S1"].best_route(), ("EXIT_A", 10.0, "EXIT_A"))
        self.assertEqual(net.routers["S8"].best_route()[0], "EXIT_B")
        self.assertEqual(net.routers["S10"].best_route()[0], "EXIT_C")
        assert_matches_central(self, net)

    def test_fire_reroutes_and_avoids_fire(self):
        net = converge(EvacuationNetwork(self.b))
        net.set_fire("S10", "S8")
        converge(net)
        for sign in self.b.signs:
            if sign in net.fire:
                continue
            path = net.path_from(sign)
            self.assertTrue(path[-1].startswith("EXIT"), path)
            self.assertFalse(set(path) & net.fire, path)
        assert_matches_central(self, net)

    def test_smoke_makes_corridor_expensive(self):
        net = EvacuationNetwork(self.b)
        net.set_smoke("S1", "EXIT_A")
        converge(net)
        self.assertNotEqual(net.routers["S2"].best_route()[2], "S1")
        assert_matches_central(self, net)

    def test_isolated_sign_reports_no_exit(self):
        net2 = EvacuationNetwork(self.b)
        net2.set_fire("S3", "S11", "S8", "S6")   # S7 is boxed in
        converge(net2)
        self.assertIsNone(net2.routers["S7"].best_route())

    def test_loop_guard_converges_faster(self):
        rounds = {}
        for guard in (True, False):
            net = converge(EvacuationNetwork(self.b, loop_guard=guard))
            net.set_fire("S10", "S8")
            rounds[guard] = net.run()
            assert_matches_central(self, net)
        self.assertLess(rounds[True], rounds[False])

    def test_random_hazards_match_central(self):
        rng = random.Random(1)
        for _ in range(40):
            net = EvacuationNetwork(self.b)
            converge(net)
            for n in rng.sample(self.b.signs, rng.randint(0, 4)):
                net.set_fire(n)
            for e in rng.sample(self.b.edges, rng.randint(0, 3)):
                net.set_smoke(e.a, e.b)
            converge(net)
            assert_matches_central(self, net)


if __name__ == "__main__":
    unittest.main()
