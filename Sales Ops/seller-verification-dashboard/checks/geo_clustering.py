"""Detect multiple new sellers from the same city in a single batch.

Often a fraud signal: same actor opening multiple accounts from one location.
"""

from collections import defaultdict

import config


def check_geo_duplicates(new_sellers, threshold=None):
    """Flag cities with >= threshold new sellers in the current batch."""
    threshold = threshold or config.CITY_CLUSTER_THRESHOLD

    city_groups = defaultdict(list)
    for s in new_sellers:
        cid = s.get("country_state_city_id")
        if cid and cid > 0:
            city_groups[cid].append(s)

    flags = []
    for city_id, sellers in city_groups.items():
        if len(sellers) >= threshold:
            flags.append({
                "type": "same_city_cluster",
                "city_id": city_id,
                "city": sellers[0].get("city_name", "Unknown"),
                "state": sellers[0].get("state_name", "Unknown"),
                "sellers": sellers,
                "count": len(sellers),
            })

    flags.sort(key=lambda f: -f["count"])
    return flags
