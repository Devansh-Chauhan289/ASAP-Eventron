"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { Star, MapPin, BedDouble, Utensils, ShieldCheck } from "lucide-react";
import type { HotelOffer } from "@/lib/types";
import { formatMoney } from "@/lib/money";

const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=70";

function formatDistance(m: number | null): string | null {
  if (m === null) return null;
  return m < 1000 ? `${m} m away` : `${(m / 1000).toFixed(1)} km away`;
}

export function HotelCard({ hotel }: { hotel: HotelOffer }) {
  const distance = formatDistance(hotel.distanceMeters);
  const offer = hotel.cheapest;

  return (
    <motion.div
      whileHover={{ y: -3 }}
      className="flex flex-col overflow-hidden rounded-lg bg-white card-shadow"
    >
      <div className="relative h-40 w-full bg-gray-100">
        {/* Hotel photos come from the provider's CDN; skip the optimizer for unknown hosts. */}
        <Image
          src={hotel.photo ?? FALLBACK_IMAGE}
          alt={hotel.name}
          fill
          unoptimized
          sizes="(max-width: 768px) 100vw, 360px"
          className="object-cover"
        />
        {hotel.rating !== null && (
          <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-ink-primary">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {hotel.rating.toFixed(1)}
            {hotel.reviewCount ? (
              <span className="font-medium text-ink-secondary">
                ({hotel.reviewCount})
              </span>
            ) : null}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-base font-bold text-ink-primary">
            {hotel.name}
          </h3>
          {hotel.stars ? (
            <span
              className="shrink-0 text-xs text-amber-500"
              aria-label={`${hotel.stars} stars`}
            >
              {"★".repeat(Math.round(hotel.stars))}
            </span>
          ) : null}
        </div>
        <p className="mt-1 flex items-center gap-1 text-xs text-ink-secondary">
          <MapPin className="h-3.5 w-3.5 shrink-0" />
          <span className="line-clamp-1">
            {distance ?? hotel.address ?? hotel.city ?? "—"}
          </span>
        </p>

        {offer && (
          <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-medium">
            {offer.roomName && (
              <span className="flex items-center gap-1 rounded-full bg-primary-50 px-2 py-0.5 text-primary">
                <BedDouble className="h-3 w-3" />
                <span className="line-clamp-1 max-w-[140px]">{offer.roomName}</span>
              </span>
            )}
            {offer.boardName && (
              <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-ink-secondary">
                <Utensils className="h-3 w-3" />
                {offer.boardName}
              </span>
            )}
            {offer.refundable && (
              <span className="flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-green-700">
                <ShieldCheck className="h-3 w-3" />
                Refundable
              </span>
            )}
          </div>
        )}

        <div className="mt-auto flex items-end justify-between pt-4">
          {offer ? (
            <div>
              <span className="text-lg font-bold text-ink-primary">
                {formatMoney(offer.perNight)}
              </span>
              <span className="text-xs text-ink-secondary"> / night</span>
              {hotel.nights > 1 && (
                <p className="text-xs text-ink-secondary">
                  {formatMoney(offer.total)} for {hotel.nights} nights
                </p>
              )}
            </div>
          ) : (
            <span className="text-sm text-ink-secondary">No rates</span>
          )}
          <button
            disabled
            title="Hotel booking is coming soon"
            className="cursor-not-allowed rounded-md bg-gray-100 px-3 py-2 text-xs font-semibold text-ink-secondary"
          >
            Booking soon
          </button>
        </div>
      </div>
    </motion.div>
  );
}
