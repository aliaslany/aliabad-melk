"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";

const ALIABAD_CENTER: [number, number] = [36.9089, 54.8689];
const TILE_URL =
  process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_ATTRIBUTION || "© OpenStreetMap contributors";

function createPinIcon() {
  return L.divIcon({
    className: "am-map-pin",
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:#0e5a4b;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.35);"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

export function MapPinPicker({
  latitude,
  longitude,
  focusCoords,
  onChange,
  readOnly = false,
}: {
  latitude: number | null;
  longitude: number | null;
  focusCoords?: { lat: number; lng: number } | null;
  onChange?: (coords: { lat: number; lng: number }) => void;
  readOnly?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      latitude != null && longitude != null ? [latitude, longitude] : ALIABAD_CENTER;

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: latitude != null && longitude != null ? 15 : 13,
      scrollWheelZoom: false,
    });

    L.tileLayer(TILE_URL, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);

    const placeMarker = (lat: number, lng: number) => {
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        const m = L.marker([lat, lng], {
          draggable: !readOnly,
          icon: createPinIcon(),
        }).addTo(map);
        if (!readOnly) {
          m.on("dragend", () => {
            const p = m.getLatLng();
            onChange?.({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) });
          });
        }
        markerRef.current = m;
      }
    };

    if (latitude != null && longitude != null) {
      placeMarker(latitude, longitude);
    }

    if (!readOnly) {
      map.on("click", (e: L.LeafletMouseEvent) => {
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        placeMarker(lat, lng);
        onChange?.({ lat, lng });
      });
    }

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (latitude != null && longitude != null) {
      if (markerRef.current) {
        markerRef.current.setLatLng([latitude, longitude]);
      } else {
        const m = L.marker([latitude, longitude], {
          draggable: !readOnly,
          icon: createPinIcon(),
        }).addTo(map);
        if (!readOnly) {
          m.on("dragend", () => {
            const p = m.getLatLng();
            onChange?.({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) });
          });
        }
        markerRef.current = m;
      }
    }
  }, [latitude, longitude, onChange, readOnly]);

  useEffect(() => {
    if (!mapRef.current || !focusCoords) return;
    mapRef.current.setView([focusCoords.lat, focusCoords.lng], 14, { animate: true });
  }, [focusCoords]);

  function handleLocateMe() {
    if (!navigator.geolocation || readOnly) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        mapRef.current?.setView([lat, lng], 16, { animate: true });
        onChange?.({ lat, lng });
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>
          {readOnly
            ? "نقطه ثبت‌شده روی نقشه"
            : "برای انتخاب موقعیت دقیق ملک یا محدوده، روی نقشه کلیک کنید یا نشانگر را جابه‌جا نمایید."}
        </span>
        {!readOnly ? (
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="rounded-lg border border-border bg-surface px-2.5 py-1 font-medium text-ink hover:border-brand disabled:opacity-50"
          >
            {locating ? "در حال یافتن موقعیت..." : "موقعیت فعلی من"}
          </button>
        ) : null}
      </div>
      <div
        ref={containerRef}
        className="h-64 w-full overflow-hidden rounded-xl border border-border bg-surface-muted z-0"
      />
      <p className="text-[11px] text-ink-muted tabular-nums" dir="ltr">
        {latitude != null && longitude != null
          ? `Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}`
          : "مختصات هنوز انتخاب نشده است (استان گلستان — شهرستان علی‌آباد کتول)"}
      </p>
    </div>
  );
}
