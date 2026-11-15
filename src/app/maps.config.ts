import type { LatLngExpression } from 'leaflet';

export const mapConfig = {
    GEOAPIFY_API_KEY: 'dcb4aaddaec942ee8692ede9a76ed0e6',
    GEOAPIFY_BASE_URL: 'https://api.geoapify.com/v1',
    TILE_URL: 'https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey={apiKey}',
    TILE_ATTRIBUTION: 'Powered by <a href="https://www.geoapify.com/">Geoapify</a> | © OpenMapTiles © OpenStreetMap contributors',

    MAP_CENTER: [47.2678, 29.1494] as LatLngExpression,
    MAP_ZOOM: 7,
};