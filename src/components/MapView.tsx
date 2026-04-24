import React, { useEffect, useRef, useState } from 'react';
import { FoodListing } from '../types';

declare global {
  interface Window {
    google: any;
    initGoogleMap: () => void;
    initTrackingMap: () => void;
  }
}

// Google Maps API key — read from VITE_ env var at runtime
const MAPS_API_KEY: string =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GOOGLE_MAPS_KEY) ||
  ((globalThis as any).process?.env?.GOOGLE_MAPS_KEY) ||
  '';

function loadGoogleMapsScript(callback: () => void, id: string) {
  if (window.google && window.google.maps) {
    callback();
    return;
  }
  if (document.getElementById('google-maps-script')) {
    const existing = document.getElementById('google-maps-script');
    existing?.addEventListener('load', callback);
    return;
  }
  const script = document.createElement('script');
  script.id = 'google-maps-script';
  script.src = `https://maps.googleapis.com/maps/api/js?key=${MAPS_API_KEY}&callback=${id}&libraries=marker`;
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
  (window as any)[id] = callback;
}

interface MapViewProps {
  listings: FoodListing[];
  userLocation: { lat: number; lng: number } | null;
  onSelectListing?: (listingId: string) => void;
}

const MapView: React.FC<MapViewProps> = ({ listings, userLocation, onSelectListing }) => {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const [mapError, setMapError] = useState(false);

  const defaultCenter = { lat: 12.9716, lng: 77.5946 }; // Bangalore
  const center = userLocation || defaultCenter;

  useEffect(() => {
    // Try Google Maps, fall back to OpenStreetMap iframe
    const initMap = () => {
      if (!mapRef.current) return;
      try {
        if (!window.google?.maps) throw new Error('No Google Maps');

        const map = new window.google.maps.Map(mapRef.current, {
          center,
          zoom: 13,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          styles: [
            { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
            { featureType: 'transit', stylers: [{ visibility: 'simplified' }] },
          ],
        });
        mapInstanceRef.current = map;

        // User location marker
        if (userLocation) {
          new window.google.maps.Marker({
            position: userLocation,
            map,
            title: 'Your Location',
            icon: {
              path: window.google.maps.SymbolPath.CIRCLE,
              scale: 10,
              fillColor: '#2563eb',
              fillOpacity: 1,
              strokeColor: '#ffffff',
              strokeWeight: 3,
            },
          });
        }

        // Listing markers
        markersRef.current.forEach(m => m.setMap(null));
        markersRef.current = listings.map(listing => {
          const urgencyColor = listing.urgency === 'HIGH' ? '#ef4444' : listing.urgency === 'MEDIUM' ? '#f59e0b' : '#10b981';
          const marker = new window.google.maps.Marker({
            position: listing.location,
            map,
            title: listing.restaurantName,
            icon: {
              path: window.google.maps.SymbolPath.CIRCLE,
              scale: 12,
              fillColor: urgencyColor,
              fillOpacity: 0.9,
              strokeColor: '#ffffff',
              strokeWeight: 2,
            },
          });

          const infoWindow = new window.google.maps.InfoWindow({
            content: `<div style="font-family:sans-serif;padding:8px;min-width:180px">
              <h3 style="font-weight:700;margin:0 0 6px;font-size:14px">${listing.restaurantName}</h3>
              <p style="color:#6b7280;font-size:12px;margin:2px 0">🍱 ${listing.quantity} servings • ${listing.foodType}</p>
              <p style="color:#6b7280;font-size:12px;margin:2px 0">🕐 ${new Date(listing.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
              <span style="background:${urgencyColor};color:white;font-size:10px;font-weight:700;padding:2px 8px;border-radius:20px;display:inline-block;margin-top:4px;text-transform:uppercase">${listing.urgency}</span>
              ${listing.imageUrl ? `<img src="${listing.imageUrl}" style="width:100%;height:80px;object-fit:cover;border-radius:8px;margin-top:8px" referrerpolicy="no-referrer"/>` : ''}
            </div>`,
          });

          marker.addListener('click', () => {
            infoWindow.open(map, marker);
            onSelectListing?.(listing.id);
          });

          return marker;
        });
      } catch {
        setMapError(true);
      }
    };

    loadGoogleMapsScript(initMap, 'initGoogleMap');

    // If Google Maps fails to load in 3s, show fallback
    const timer = setTimeout(() => {
      if (!window.google?.maps) setMapError(true);
    }, 3000);

    return () => clearTimeout(timer);
  }, [listings, userLocation]);

  if (mapError) {
    // Fallback: OpenStreetMap iframe (always works, no key needed)
    const lat = center.lat;
    const lng = center.lng;
    const bbox = `${lng - 0.05},${lat - 0.05},${lng + 0.05},${lat + 0.05}`;
    return (
      <div className="relative h-[400px] sm:h-[500px] w-full rounded-3xl overflow-hidden border border-gray-100 shadow-sm">
        <iframe
          title="Food Map"
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`}
          className="w-full h-full border-0"
          loading="lazy"
        />
        {/* Listing overlays */}
        <div className="absolute bottom-4 left-4 right-4 bg-white/95 backdrop-blur rounded-2xl p-3 shadow-lg border border-gray-100">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">
            📍 {listings.length} Active Listings in Area
          </p>
          <div className="flex flex-wrap gap-2 max-h-20 overflow-y-auto">
            {listings.slice(0, 6).map(l => (
              <button
                key={l.id}
                onClick={() => onSelectListing?.(l.id)}
                className="text-[10px] font-bold px-2 py-1 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 transition-colors"
              >
                {l.restaurantName} ({l.quantity} srv)
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-[400px] sm:h-[500px] w-full rounded-3xl overflow-hidden border border-gray-100 shadow-sm">
      <div ref={mapRef} className="w-full h-full" />
      {/* Legend */}
      <div className="absolute bottom-4 left-4 bg-white/95 backdrop-blur rounded-2xl px-3 py-2 shadow-lg border border-gray-100 flex items-center gap-3">
        <div className="flex items-center gap-1.5 text-[10px] font-bold text-gray-600">
          <span className="w-3 h-3 rounded-full bg-red-500 inline-block" />HIGH
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-bold text-gray-600">
          <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" />MED
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-bold text-gray-600">
          <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />LOW
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-bold text-blue-600">
          <span className="w-3 h-3 rounded-full bg-blue-600 inline-block" />You
        </div>
      </div>
    </div>
  );
};

export default MapView;
