"""Refresh only the public, non-identifying fields used in Delivery. Python 3, standard library."""
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

root = Path(__file__).resolve().parents[2] / 'assets/stories/from-map-to-decision'

def get(url, **params):
    with urlopen(url + '?' + urlencode(params), timeout=60) as response:
        return json.load(response)


def write(name, value):
    (root / name).write_text(json.dumps(value, separators=(',', ':')) + '\n', encoding='utf8')


# City of Austin, Austin Resource Recovery, public domain. No route, time of day or load IDs.
days = ['2020-05-28', '2020-05-29']
sites = ['BALCONES RECYCLING', 'TDS - MRF']
rows = get('https://data.austintexas.gov/resource/mbnu-4wq9.json', **{
    '$select': 'report_date,dropoff_site,load_weight',
    '$where': "load_type='RECYCLING - SINGLE STREAM' and report_date between '2020-05-28' and '2020-05-29'",
    '$order': 'report_date,dropoff_site,load_weight',
})
weights = {site: [[] for day in days] for site in sites}
for row in rows:
    weights[row['dropoff_site']][days.index(row['report_date'][:10])].append(int(row['load_weight']))
if len(rows) != 102 or any(w <= 0 for bins in weights.values() for day in bins for w in day):
    raise ValueError('Review the source and narrative before changing this example.')

# Census 2020 incorporated places, generalized for regional context.
city = get('https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/25/query',
           where="GEOID='4805000'", outFields='GEOID,NAME', outSR=4326,
           geometryPrecision=4, maxAllowableOffset=0.0015, f='geojson')
area, = city['features']
if area['properties']['GEOID'] != '4805000' or area['geometry']['type'] != 'MultiPolygon':
    raise ValueError('Unexpected boundary')
area['properties'] = dict(id='city', label='City boundary · 2020', labelFr='Limite municipale · 2020')
write('city.geojson', city)
# Locations rounded to 0.01 degrees, using the Census geocoder for the public facility addresses.
write('recycling.json', dict(days=days, sites=[
    dict(id='north', position=[-97.63, 30.33], pounds=weights[sites[0]]),
    dict(id='south', position=[-97.76, 30.10], pounds=weights[sites[1]]),
]))
