import { HttpClient, HttpParams } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { map, Observable } from "rxjs";
import { mapConfig } from "../maps.config";
import type { Feature, MultiLineString } from "geojson";

export interface GeoPoint {
    lat: number;
    lon: number;
}

export interface AddressSuggestion extends GeoPoint {
    text: string;
}

export interface RouteResult {
    distance: number;
    time: number;
    feature: Feature<MultiLineString>;
}

interface AutocompleteResponse {
    results: { formatted: string; lat: number; lon: number }[];
}

interface RouteResponse {
    features: Feature<MultiLineString, { distance: number; time: number }>[];
}
@Injectable({
    providedIn: "root",
})
export class GeoapifyApi {
    private readonly baseUrl = mapConfig.GEOAPIFY_BASE_URL;

    constructor(private http: HttpClient) {}

    autocomplete(text: string): Observable<AddressSuggestion[]> {
        const params = new HttpParams()
            .set('text', text)
            .set('lang', 'ru')
            .set('limit', 5)
            .set('format', 'json')
            .set('apiKey', mapConfig.GEOAPIFY_API_KEY);

        return this.http
            .get<AutocompleteResponse>(`${this.baseUrl}/geocode/autocomplete`, { params })
            .pipe(
                map((res) => (res.results ?? []).map((r) => ({ text: r.formatted, lat: r.lat, lon: r.lon}))),
            );
    }

    route(from: GeoPoint, to: GeoPoint): Observable<RouteResult> {
        const params = new HttpParams()
            .set('waypoints', `${from.lat},${from.lon}|${to.lat},${to.lon}`)
            .set('mode', 'drive')
            .set('apiKey', mapConfig.GEOAPIFY_API_KEY);

        return this.http.get<RouteResponse>(`${this.baseUrl}/routing`, { params }).pipe(
            map((res) => {
                const feature = res.features?.[0];
                if (!feature) {
                    throw new Error('Route not found');
                }
                return { distance: feature.properties.distance, time: feature.properties.time, feature };
            }),
        );
    }
}