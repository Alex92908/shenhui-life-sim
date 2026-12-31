"""Rebuild only the mapped Haixin superstructure."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_bridge_superstructures import haixin

haixin()
