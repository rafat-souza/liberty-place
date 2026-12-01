import { useEffect, useState } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import {
  NDKEvent,
  type NDKFilter,
  type NDKUserProfile,
  type NostrEvent,
} from "@nostr-dev-kit/ndk";
import { nip19 } from "nostr-tools";
import toast from "react-hot-toast";

import { useNDK } from "../providers/NDKProvider";
import { useAuth } from "../providers/AuthProvider";
import { useChatStore } from "../store/chatStore";

interface ListingRouteState {
  rawEvent?: NostrEvent;
  sellerProfile?: NDKUserProfile | null;
}

export function ListingDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const routeState = routeLocation.state as ListingRouteState | null;
  const { ndk } = useNDK();
  const { currentUser } = useAuth();

  const [event, setEvent] = useState<NDKEvent | null>(() =>
    ndk && routeState?.rawEvent ? new NDKEvent(ndk, routeState.rawEvent) : null,
  );
  const [profile, setProfile] = useState<NDKUserProfile | null>(
    routeState?.sellerProfile ?? null,
  );
  const [isLoading, setIsLoading] = useState(!routeState?.rawEvent);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  useEffect(() => {
    if (!ndk || !id) return;

    let isMounted = true;

    if (routeState?.rawEvent) {
      const stateEvent = new NDKEvent(ndk, routeState.rawEvent);
      setEvent(stateEvent);
      setIsLoading(false);

      if (!routeState.sellerProfile) {
        stateEvent.author
          .fetchProfile()
          .then((p) => {
            if (isMounted && p) setProfile(p);
          })
          .catch(() => {});
      }
      return () => {
        isMounted = false;
      };
    }

    let filter: NDKFilter = { ids: [id], kinds: [30402] };
    if (id.startsWith("naddr1")) {
      try {
        const decoded = nip19.decode(id);
        if (decoded.type === "naddr") {
          filter = {
            kinds: [decoded.data.kind],
            authors: [decoded.data.pubkey],
            "#d": [decoded.data.identifier],
          };
        }
      } catch {}
    }

    setIsLoading(true);
    let settled = false;
    let foundEvent: NDKEvent | null = null;

    const sub = ndk.subscribe(filter, { closeOnEose: true });

    const finish = (ev: NDKEvent | null) => {
      if (settled || !isMounted) return;
      settled = true;
      clearTimeout(timeoutId);
      sub.stop();

      if (!ev) {
        toast.error("Listing not found.");
        setIsLoading(false);
        navigate("/");
        return;
      }

      setEvent(ev);
      setIsLoading(false);

      ev.author
        .fetchProfile()
        .then((p) => {
          if (isMounted && p) setProfile(p);
        })
        .catch(() => {});
    };

    const timeoutId = setTimeout(() => finish(foundEvent), 6000);

    sub.on("event", (ev: NDKEvent) => {
      foundEvent = ev;
      finish(ev);
    });

    sub.on("eose", () => {
      if (foundEvent) finish(foundEvent);
    });

    return () => {
      isMounted = false;
      clearTimeout(timeoutId);
      sub.stop();
    };
  }, [ndk, id, navigate, routeState]);

  if (isLoading)
    return (
      <p className="p-8 text-center text-muted-foreground">
        Loading details...
      </p>
    );
  if (!event) return null;

  const title = event.tags.find((t) => t[0] === "title")?.[1] || "Untitled";
  const price = event.tags.find((t) => t[0] === "price")?.[1] || "0";
  const currency = event.tags.find((t) => t[0] === "price")?.[2] || "";
  const location =
    event.tags.find((t) => t[0] === "location")?.[1] || "No location";
  const images = event.tags.filter((t) => t[0] === "image").map((t) => t[1]);
  const description =
    event.content ||
    event.tags.find((t) => t[0] === "summary")?.[1] ||
    "No description provided.";

  const sellerName = profile?.name || profile?.displayName || "Anonymous";
  const sellerPicture = profile?.image || profile?.picture;
  const publishDate = event.created_at
    ? new Date(event.created_at * 1000).toLocaleDateString()
    : "Unknown date";

  const handleContactSeller = () => {
    if (!currentUser) {
      toast.error("You must be logged in to contact the seller.");
      return;
    }

    const {
      setActiveContact,
      setIsOpen,
      addOrUpdateContact,
      setProductContext,
    } = useChatStore.getState();

    addOrUpdateContact(event.pubkey, {
      profile: profile || undefined,
    });
    setProductContext({
      title: title,
      image: images.length > 0 ? images[0] : undefined,
      listingId: event.id || id || "",
    });
    setActiveContact(event.pubkey);
    setIsOpen(true);
  };

  return (
    <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 bg-background">
      {/* Left side: gallery */}
      <div className="space-y-4">
        <div className="w-full aspect-square bg-muted/20 rounded-xl overflow-hidden border border-border">
          {images.length > 0 ? (
            <img
              src={images[currentImageIndex]}
              alt={title}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
              <svg
                className="w-24 h-24"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1"
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
            </div>
          )}
        </div>

        {/* mini images */}
        {images.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-2">
            {images.map((img, idx) => (
              <button
                key={idx}
                onClick={() => setCurrentImageIndex(idx)}
                className={`w-20 h-20 shrink-0 rounded-md overflow-hidden border-2 transition-all cursor-pointer ${
                  currentImageIndex === idx
                    ? "border-primary"
                    : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <img
                  src={img}
                  alt={`Thumbnail ${idx}`}
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Right side: information */}
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground mb-2">{title}</h1>
          <p className="text-3xl font-black text-primary">
            {price} {currency}
          </p>
        </div>

        <div className="flex items-center gap-1.5 text-muted-foreground border-b border-border pb-6">
          <svg
            className="w-5 h-5 text-primary/70 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
            />
          </svg>
          <span>{location}</span>
          <span className="mx-2">•</span>
          <span>Listed on {publishDate}</span>
        </div>

        {/* Seller card and contact */}
        <div className="bg-card p-4 rounded-xl border border-border flex items-center justify-between shadow-sm">
          <Link
            to={`/seller/${event.pubkey}`}
            className="flex items-center gap-3"
          >
            {sellerPicture ? (
              <img
                src={sellerPicture}
                alt={sellerName}
                className="w-12 h-12 rounded-full object-cover border border-border"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
                <span className="text-lg font-bold text-primary">
                  {sellerName.substring(0, 2).toUpperCase()}
                </span>
              </div>
            )}
            <div className="flex flex-col">
              <span className="text-xs text-muted-foreground uppercase font-semibold">
                Seller
              </span>
              <span className="font-bold text-foreground">{sellerName}</span>
            </div>
          </Link>

          <button
            onClick={handleContactSeller}
            className="bg-primary text-primary-foreground px-5 py-2.5 rounded-md font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
          >
            Message
          </button>
        </div>

        {/* Description */}
        <div>
          <h3 className="text-lg font-bold mb-3 text-foreground">
            Description
          </h3>
          <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">
            {description}
          </p>
        </div>
      </div>
    </div>
  );
}
