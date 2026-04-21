import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import { FoodListing } from '../types';
import { Package, Clock } from 'lucide-react';

// Fix for Leaflet default icons in Vite
// @ts-ignore
import icon from 'leaflet/dist/images/marker-icon.png';
// @ts-ignore
import iconShadow from 'leaflet/dist/images/marker-shadow.png';

let DefaultIcon = L.icon({
    iconUrl: icon,
    shadowUrl: iconShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41]
});

L.Marker.prototype.options.icon = DefaultIcon;

interface MapViewProps {
  listings: FoodListing[];
  userLocation: { lat: number; lng: number } | null;
  onSelectListing?: (listingId: string) => void;
}

// Sub-component to handle map movement and filtering
function BoundsFilter({ allListings, onVisibleListingsChange }: { 
  allListings: FoodListing[], 
  onVisibleListingsChange: (listings: FoodListing[]) => void 
}) {
  const map = useMapEvents({
    moveend: () => {
      const bounds = map.getBounds();
      const visible = allListings.filter(listing => 
        bounds.contains([listing.location.lat, listing.location.lng])
      );
      onVisibleListingsChange(visible);
    },
    zoomend: () => {
      const bounds = map.getBounds();
      const visible = allListings.filter(listing => 
        bounds.contains([listing.location.lat, listing.location.lng])
      );
      onVisibleListingsChange(visible);
    }
  });

  // Initial filter on mount
  useEffect(() => {
    const bounds = map.getBounds();
    const visible = allListings.filter(listing => 
      bounds.contains([listing.location.lat, listing.location.lng])
    );
    onVisibleListingsChange(visible);
  }, [allListings]);

  return null;
}

function ChangeView({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, map.getZoom());
  }, [center, map]);
  return null;
}

const MapView: React.FC<MapViewProps> = ({ listings, userLocation, onSelectListing }) => {
  const [visibleListings, setVisibleListings] = useState<FoodListing[]>([]);
  const defaultCenter: [number, number] = [12.9716, 77.5946]; // Bangalore
  const center: [number, number] = useMemo(() => 
    userLocation ? [userLocation.lat, userLocation.lng] : defaultCenter
  , [userLocation]);

  const handleVisibleListingsChange = useCallback((visible: FoodListing[]) => {
    setVisibleListings(visible);
  }, []);

  return (
    <div className="h-[400px] sm:h-[500px] w-full rounded-3xl overflow-hidden border border-gray-100 shadow-sm">
      <MapContainer 
        center={center} 
        zoom={13} 
        scrollWheelZoom={false}
        style={{ height: '100%', width: '100%' }}
        preferCanvas={true} // Performance optimization for large datasets
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        
        {userLocation && (
          <Marker position={[userLocation.lat, userLocation.lng]}>
            <Popup>
              <div className="font-bold">Your Location</div>
            </Popup>
          </Marker>
        )}

        <MarkerClusterGroup
          chunkedLoading={true} // Optimizes performance for large numbers of markers
          maxClusterRadius={40} // Default 80, 40 groups them closer together, better for many fast-updating points
          spiderfyOnMaxZoom={true} // Extends clusters into spider webs when closely packed at max zoom
          showCoverageOnHover={true}
          polygonOptions={{
            fillColor: '#3b82f6',
            color: '#2563eb',
            weight: 2,
            opacity: 1,
            fillOpacity: 0.15
          }}
        >
          {visibleListings.map((listing) => (
            <Marker 
              key={listing.id} 
              position={[listing.location.lat, listing.location.lng]}
              eventHandlers={{
                click: () => onSelectListing?.(listing.id),
              }}
            >
              <Popup>
                <div className="p-2 min-w-[200px]">
                  <h3 className="font-bold text-gray-900 mb-2">{listing.restaurantName}</h3>
                  <div className="space-y-2 text-xs text-gray-500">
                    <div className="flex items-center gap-2">
                      <Package className="w-3 h-3" />
                      <span>{listing.quantity} servings • {listing.foodType}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(listing.timestamp).toLocaleTimeString()}</span>
                    </div>
                  </div>
                  {listing.imageUrl && (
                    <img 
                      src={listing.imageUrl} 
                      alt="Food" 
                      className="mt-3 w-full h-24 object-cover rounded-xl"
                      referrerPolicy="no-referrer"
                    />
                  )}
                </div>
              </Popup>
            </Marker>
          ))}
        </MarkerClusterGroup>
        
        <BoundsFilter 
          allListings={listings} 
          onVisibleListingsChange={handleVisibleListingsChange} 
        />
        <ChangeView center={center} />
      </MapContainer>
    </div>
  );
};

export default MapView;
