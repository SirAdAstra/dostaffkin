import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  filter,
  map,
  of,
  Subscription,
  switchMap,
  tap,
} from 'rxjs';
import { Header } from '../../header/header';
import { DELIVERY_SIZES, DELIVERY_SPEEDS } from './order.config';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { UpperCasePipe } from '@angular/common';
import { DeliveryApi } from '../../services/delivery-api';
import { AddressSuggestion, GeoapifyApi, GeoPoint, RouteResult } from '../../services/geoapify-api';
import * as L from 'leaflet';
import { mapConfig } from '../../maps.config';

type RouteField = 'from' | 'to';

interface CalculationResult {
  from: string;
  to: string;
  size: string;
  distance: string;
  duration: number;
  rate: number;
  total: number;
  speed: string;
}

@Component({
  selector: 'app-order',
  imports: [Header, UpperCasePipe, ReactiveFormsModule],
  templateUrl: './order.html',
  styleUrl: './order.css',
})
export class Order implements AfterViewInit, OnDestroy {
  public readonly sizes = DELIVERY_SIZES;
  public readonly speeds = DELIVERY_SPEEDS;

  private readonly mapElement = viewChild.required<ElementRef<HTMLDivElement>>('map');
  private map?: L.Map;
  private routeLayer?: L.LayerGroup;
  private routeSub?: Subscription;

  public readonly suggestions = {
    from: signal<AddressSuggestion[]>([]),
    to: signal<AddressSuggestion[]>([]),
  };
  public readonly points = {
    from: signal<GeoPoint | null>(null),
    to: signal<GeoPoint | null>(null),
  };

  public routeForm: FormGroup;
  public orderForm: FormGroup;

  public readonly orderId = signal<number | null>(null);
  public readonly calculationResult = signal<CalculationResult | null>(null);

  constructor(
    private formBuilder: FormBuilder,
    private deliveryApi: DeliveryApi,
    private geoapify: GeoapifyApi,
    private destroyRef: DestroyRef,
  ) {
    this.routeForm = this.formBuilder.group({
      from: ['', Validators.required],
      to: ['', Validators.required],
      size: ['xs', Validators.required],
      speed: ['regular', Validators.required],
    });
    this.orderForm = this.formBuilder.group({
      name: ['', Validators.required],
      phone: ['', [Validators.required]],
      comment: [''],
    });
    this.listenSuggestions('from');
    this.listenSuggestions('to');
  }

  ngAfterViewInit(): void {
    this.map = L.map(this.mapElement().nativeElement, {
      zoomControl: false,
      attributionControl: true,
    }).setView(mapConfig.MAP_CENTER, mapConfig.MAP_ZOOM);

    L.tileLayer(mapConfig.TILE_URL, {
      maxZoom: 19,
      attribution: mapConfig.TILE_ATTRIBUTION,
      apiKey: mapConfig.GEOAPIFY_API_KEY,
    } as L.TileLayerOptions).addTo(this.map);

    L.control.zoom({ position: 'topright' }).addTo(this.map);
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    this.map?.remove();
  }

  public selectSize(size: string) {
    this.routeForm.controls['size'].setValue(size);
  }

  public selectSpeed(speed: string) {
    this.routeForm.controls['speed'].setValue(speed);
  }

  public calculate() {
    this.calculationResult.set(null);

    const fromPoint = this.points.from();
    const toPoint = this.points.to();
    if (!this.map || this.routeForm.invalid || !fromPoint || !toPoint) {
      return;
    }

    const { from, to, size, speed } = this.routeForm.getRawValue();
    const sizeConfig = this.sizes.find((item) => item.value === size);
    if (!sizeConfig) {
      return this.failedCalculation();
    }

    this.routeSub?.unsubscribe();
    this.routeSub = this.geoapify.route(fromPoint, toPoint).subscribe({
      next: (route) => {
        this.drawRoute(route, fromPoint, toPoint);

        const km = route.distance / 1000;
        let total = Math.max(sizeConfig.min, Math.ceil(km * sizeConfig.rate));
        let duration = Math.min(30, 1 + Math.ceil(km / 80));
        if (speed === 'fast') {
          total = Math.ceil(total * 1.15);
          duration = Math.ceil(duration - duration * 0.3);
        }

        this.calculationResult.set({
          from,
          to,
          size,
          distance: km.toFixed(1),
          duration,
          rate: sizeConfig.rate,
          total,
          speed,
        });
      },
      error: () => this.failedCalculation(),
    });
  }

  private drawRoute(route: RouteResult, from: GeoPoint, to: GeoPoint) {
    if (!this.map) {
      return;
    }

    this.routeLayer?.remove();

    const line = L.geoJSON(route.feature, {
      style: { color: '#ff8c00', weight: 5, opacity: 0.85 },
    });
    const marker = (p: GeoPoint, color: string) =>
      L.circleMarker([p.lat, p.lon], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 1,
      });

    this.routeLayer = L.layerGroup([line, marker(from, 'orange'), marker(to, 'green')]).addTo(
      this.map,
    );

    this.map.fitBounds(line.getBounds(), {
      paddingTopLeft: [420, 130],
      paddingBottomRight: [40, 40],
    });
  }

  private failedCalculation() {
    this.calculationResult.set(null);
    this.routeLayer?.remove();
    this.routeLayer = undefined;
    alert('Не удалось построить маршрут. Проверьте адреса и выбранные параметры.');
  }

  private listenSuggestions(field: RouteField) {
    this.routeForm.controls[field].valueChanges
      .pipe(
        tap(() => this.points[field].set(null)),
        debounceTime(400),
        map((value: string | null) => (value ?? '').trim()),
        distinctUntilChanged(),
        filter(() => !this.points[field]()),
        switchMap((text) =>
          text.length < 3
            ? of([])
            : this.geoapify.autocomplete(text).pipe(catchError(() => of([]))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((list) => this.suggestions[field].set(list));
  }

  public selectSuggestion(field: RouteField, s: AddressSuggestion) {
    this.routeForm.controls[field].setValue(s.text, { emitEvent: false });
    this.points[field].set({ lat: s.lat, lon: s.lon });
    this.suggestions[field].set([]);
  }

  public closeSuggestions(field: RouteField) {
    this.suggestions[field].set([]);
  }

  public submitOrder() {
    const calculation = this.calculationResult();
    if (!calculation) {
      alert('Сначала рассчитайте стоимость, чтобы оформить заявку');
      return;
    }

    if (this.orderForm.invalid) {
      alert('Введите имя и корректный телефон');
      return;
    }

    const { name, phone, comment } = this.orderForm.getRawValue();
    const trimmedName = (name ?? '').trim();
    const trimmedPhone = (phone ?? '').trim();
    const trimmedComment = (comment ?? '').trim();

    const payload = {
      customer: { name: trimmedName, phone: trimmedPhone, comment: trimmedComment },
      calculation: calculation,
      createdAt: new Date().toISOString(),
    };

    this.deliveryApi.createDelivery(payload).subscribe((response) => {
      if ('error' in response) {
        alert(response.error);
        return;
      }

      this.orderId.set(response.id);
    });
  }
}
