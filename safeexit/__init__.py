"""SafeExit - emergency exit signs that behave like routers.

Every exit sign in a building is modelled as a router. Signs exchange
distance vectors with their neighbours (distributed Bellman-Ford, the same
idea used by RIP) so that each sign learns the shortest *safe* path to the
nearest exit and points people in that direction. When a fire or smoke is
reported, link costs change and the network re-converges automatically.
"""

from .building import Building
from .router import INF, MAX_COST, SignRouter, EvacuationNetwork
from .bellman_ford import bellman_ford

__all__ = [
    "Building",
    "INF",
    "MAX_COST",
    "SignRouter",
    "EvacuationNetwork",
    "bellman_ford",
]
