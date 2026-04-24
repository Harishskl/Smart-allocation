import React, { useEffect, useRef, useState } from 'react';
import { FoodListing } from '../types';
import { AlertCircle, Navigation } from 'lucide-react';
import { cn } from './Shared';

declare global {
  interface Window {
    google: any;
    initTrackingMap: () => void;
  }
}

// Google Maps API key — read from VITE_ env var at runtime
const MAPS_API_KEY: string =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GOOGLE_MAPS_KEY) ||
  ((globalThis as any).process?.env?.GOOGLE_MAPS_KEY) ||
  '';

function loadGoogleMapsScript(callback: () => void) {
  if (window.google && window.google.maps) {
    callback();
    return;
  }
  const existing = document.getElementById('google-maps-script');
  if (existing) {
    existing.addEventListener('load', callback);
    return;
  }
  const script = document.createElement('script');
  script.id = 'google-maps-script';
  script.src = `https://maps.googleapis.com/maps/api/js?key=${MAPS_API_KEY}&callback=initTrackingMap`;
  script.async = true;
  script.defer = true;
  window.initTrackingMap = callback;
  document.head.appendChild(script);
}

interface TrackingMapProps {
  listing: FoodListing;
  volunteerLocation?: { lat: number; lng: number };
  destinationLocation?: { lat: number; lng: number };
}

const TrackingMap: React.FC<TrackingMapProps> = ({ listing, volunteerLocation, destinationLocation }) => {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const volMarkerRef = useRef<any>(null);
  const routeLineRef = useRef<any>(null);
  const progressLineRef = useRef<any>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  const volPos = volunteerLocation || listing.currentLocation;
  const pickupPos = listing.location;
  const ngoPos = destinationLocation || listing.location;
  const center = volPos || pickupPos;

  // Pause detection
  useEffect(() => {
    if (!listing.lastUpdated) return;
    const check = () => {
      const lastUpdate = new Date(listing.lastUpdated!).getTime();
      setIsPaused(Date.now() - lastUpdate > 30000);
    };
    check();
    const interval = setInterval(check, 10000);
    return () => clearInterval(interval);
  }, [listing.lastUpdated]);

  // Initialize map
  useEffect(() => {
    const init = () => {
      if (!mapRef.current) return;
      try {
        if (!window.google?.maps) throw new Error('No Maps');

        const map = new window.google.maps.Map(mapRef.current, {
          center,
          zoom: 15,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          styles: [
            { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
          ],
        });
        mapInstanceRef.current = map;

        // Pickup marker (purple)
        new window.google.maps.Marker({
          position: pickupPos,
          map,
          title: `Pickup: ${listing.restaurantName}`,
          icon: {
            path: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5S10.62 6.5 12 6.5s2.5 1.12 2.5 2.5S13.38 11.5 12 11.5z',
            fillColor: '#7c3aed',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
            scale: 1.8,
            anchor: new window.google.maps.Point(12, 22),
          },
        });

        // NGO destination marker (green)
        if (destinationLocation) {
          new window.google.maps.Marker({
            position: ngoPos,
            map,
            title: 'NGO Destination',
            icon: {
              path: 'M3 21h18M3 7v1a3 3 0 006 0V7m0 1a3 3 0 006 0V7m0 1a3 3 0 006 0V7M4 21V4a2 2 0 012-2h12a2 2 0 012 2v17',
              fillColor: '#059669',
              fillOpacity: 1,
              strokeColor: '#ffffff',
              strokeWeight: 2,
              scale: 1.6,
              anchor: new window.google.maps.Point(12, 22),
            },
          });
        }

        // Route line (dashed - pickup to NGO)
        if (ngoPos !== pickupPos) {
          routeLineRef.current = new window.google.maps.Polyline({
            path: [pickupPos, ngoPos],
            geodesic: true,
            strokeColor: '#e2e8f0',
            strokeOpacity: 0,
            strokeWeight: 6,
            icons: [{
              icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, scale: 4 },
              offset: '0',
              repeat: '20px',
            }],
            map,
          });
        }

        // Progress line (pickup to volunteer)
        if (volPos) {
          progressLineRef.current = new window.google.maps.Polyline({
            path: [pickupPos, volPos],
            geodesic: true,
            strokeColor: '#2563eb',
            strokeOpacity: 0.8,
            strokeWeight: 5,
            map,
          });

          // Remaining dashed line (volunteer to NGO)
          new window.google.maps.Polyline({
            path: [volPos, ngoPos],
            geodesic: true,
            strokeColor: '#3b82f6',
            strokeOpacity: 0,
            strokeWeight: 4,
            icons: [{
              icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, scale: 3 },
              offset: '0',
              repeat: '15px',
            }],
            map,
          });
        }

        setMapReady(true);
      } catch {
        setMapReady(false);
      }
    };

    const timer = setTimeout(() => {
      if (!window.google?.maps) setMapReady(false);
    }, 4000);

    loadGoogleMapsScript(init);
    return () => clearTimeout(timer);
  }, []);

  // Update volunteer marker position
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !volPos || !window.google?.maps) return;

    if (volMarkerRef.current) {
      volMarkerRef.current.setPosition(volPos);
    } else {
      volMarkerRef.current = new window.google.maps.Marker({
        position: volPos,
        map,
        title: 'Volunteer',
        icon: {
          path: window.google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
          scale: 6,
          fillColor: '#2563eb',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2,
          rotation: 0,
        },
        zIndex: 999,
      });
    }

    // Update progress line
    if (progressLineRef.current) {
      progressLineRef.current.setPath([pickupPos, volPos]);
    }

    map.panTo(volPos);
  }, [volPos?.lat, volPos?.lng]);

  // Fallback map using OpenStreetMap embed
  const lat = center.lat;
  const lng = center.lng;

  return (
    <div className="relative h-full w-full rounded-2xl overflow-hidden shadow-inner border border-gray-100">
      {/* Map container */}
      <div ref={mapRef} className="w-full h-full" />

      {/* OpenStreetMap fallback when Google Maps fails */}
      {!mapReady && !window.google?.maps && (
        <div className="absolute inset-0">
          <iframe
            title="Tracking Map"
            src={`https://www.openstreetmap.org/export/embed.html?bbox=${lng-0.03},${lat-0.03},${lng+0.03},${lat+0.03}&layer=mapnik&marker=${lat},${lng}`}
            className="w-full h-full border-0"
            loading="lazy"
          />
        </div>
      )}

      {/* Status overlay */}
      <div className="absolute top-4 left-4 right-4 flex justify-between items-start pointer-events-none z-10">
        <div className="bg-white/90 backdrop-blur-sm p-3 rounded-2xl shadow-lg border border-gray-100 pointer-events-auto">
          <div className="flex items-center gap-3">
            <div className={cn(
              'w-2.5 h-2.5 rounded-full',
              isPaused
                ? 'bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.5)]'
                : 'bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.5)]'
            )} />
            <div>
              <p className="text-[9px] font-black uppercase tracking-widest text-gray-400">Status</p>
              <p className="text-xs font-bold text-gray-900">
                {isPaused ? 'Tracking Paused' : 'Live Tracking Active'}
              </p>
            </div>
          </div>
        </div>

        {listing.estimatedArrival && (
          <div className="bg-blue-600 p-3 rounded-2xl shadow-lg pointer-events-auto text-white">
            <p className="text-[9px] font-black uppercase tracking-widest opacity-70">ETA</p>
            <p className="text-sm font-black">
              {new Date(listing.estimatedArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
        )}
      </div>

      {/* Pickup info panel (bottom) */}
      <div className="absolute bottom-4 left-4 right-4 bg-white/95 backdrop-blur rounded-2xl p-3 shadow-lg border border-gray-100 z-10">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Pickup</p>
            <p className="font-bold text-gray-900 text-sm">{listing.restaurantName}</p>
            <p className="text-[10px] text-gray-500">{listing.quantity} servings • {listing.foodType}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <div className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase',
              listing.urgency === 'HIGH' ? 'bg-red-50 text-red-600' :
              listing.urgency === 'MEDIUM' ? 'bg-amber-50 text-amber-600' :
              'bg-emerald-50 text-emerald-600'
            )}>
              <Navigation className="w-3 h-3" />
              {listing.status}
            </div>
          </div>
        </div>
      </div>

      {isPaused && (
        <div className="absolute inset-0 bg-gray-900/10 backdrop-blur-[1px] flex items-center justify-center pointer-events-none z-20">
          <div className="bg-white px-4 py-2 rounded-full shadow-xl border border-gray-100 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-orange-500" />
            <span className="text-xs font-bold text-gray-700">Waiting for GPS signal...</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default TrackingMap;
