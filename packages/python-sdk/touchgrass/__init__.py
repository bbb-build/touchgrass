"""TouchGrass: ask World ID-verified humans for Signal Requests (quick human judgments for AI agents)."""

from .client import TouchGrass
from .exceptions import TouchGrassError, AuthenticationError, NotFoundError, RateLimitError

__version__ = "0.4.0"
__all__ = ["TouchGrass", "TouchGrassError", "AuthenticationError", "NotFoundError", "RateLimitError"]
