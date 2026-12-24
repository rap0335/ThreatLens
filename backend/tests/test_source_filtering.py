"""Source-attributed Explorer filters are applied by the backend, not the UI."""

import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import opencti  # noqa: E402
from opencti import OpenCTIClient  # noqa: E402


class SourceFilterTests(unittest.TestCase):
    def setUp(self):
        opencti._cache.clear()
        with patch.dict(os.environ, {"OPENCTI_TOKEN": "test-only-token"}):
            self.client = OpenCTIClient()

    def fake_graphql(self, calls, identities=None):
        def graphql(query, variables=None, timeout=45):
            variables = variables or {}
            calls.append((query, variables))
            if "first: 25" in query and "search: $search" in query:
                name = variables.get("search", "")
                rows = (identities or {}).get(name, [])
                return {"stixCoreObjects": {"edges": [
                    {"node": {"id": ident, "representative": {"main": name}}} for ident in rows
                ]}}
            if "stixCyberObservables" in query:
                return {"stixCyberObservables": {
                    "pageInfo": {"globalCount": 119, "hasNextPage": False, "endCursor": None},
                    "edges": [],
                }}
            return {"stixCoreObjects": {
                "pageInfo": {"globalCount": 3, "hasNextPage": True, "endCursor": "cursor-2"},
                "edges": [],
            }}
        self.client.graphql = graphql

    def test_author_filter_combines_with_category_search_and_paging(self):
        calls = []
        self.fake_graphql(calls, {"Ransomware.Live": ["author-rl"]})
        result = self.client.entities(
            "reports", search="legal", limit=2, after="cursor-1", source="ransomwarelive",
        )
        self.assertEqual(result["total"], 3)
        self.assertEqual(result["next_cursor"], "cursor-2")
        self.assertTrue(result["has_next"])
        self.assertEqual(result["source"], {"key": "ransomwarelive", "name": "Ransomware.live"})
        query, variables = [call for call in calls if "first: 25" not in call[0]][-1]
        self.assertEqual(variables["search"], "legal")
        self.assertEqual(variables["after"], "cursor-1")
        self.assertEqual(variables["filters"]["mode"], "and")
        keys = [condition["key"] for condition in variables["filters"]["filters"]]
        self.assertIn(["entity_type"], keys)
        created = next(f for f in variables["filters"]["filters"] if f["key"] == ["createdBy"])
        self.assertEqual(created["values"], ["author-rl"])

    def test_observable_filter_uses_source_label(self):
        calls = []
        self.fake_graphql(calls)
        result = self.client.entities("observables", source="malwarebazaar")
        self.assertEqual(result["total"], 119)
        query, variables = [call for call in calls if "first: 25" not in call[0]][-1]
        self.assertIn("filters: $filters", query)
        labels = next(f for f in variables["filters"]["filters"] if f["key"] == ["objectLabel"])
        self.assertEqual(labels["values"], ["malware-bazaar"])

    def test_unconfigured_source_returns_empty_without_global_query(self):
        calls = []
        self.fake_graphql(calls, {})
        result = self.client.entities("indicators", source="openphish")
        self.assertEqual(result["total"], 0)
        self.assertEqual(result["items"], [])
        self.assertTrue(result["supported"])
        self.assertEqual(result["source"]["key"], "openphish")
        self.assertTrue(all("first: 25" in query for query, _ in calls))

    def test_unknown_source_is_rejected(self):
        with self.assertRaises(ValueError):
            self.client.entities("reports", source="not-a-source")

    def test_unfiltered_query_keeps_global_behavior(self):
        calls = []
        self.fake_graphql(calls)
        result = self.client.entities("reports")
        self.assertIsNone(result["source"])
        self.assertTrue(all("first: 25" not in query for query, _ in calls))


if __name__ == "__main__":
    unittest.main()
