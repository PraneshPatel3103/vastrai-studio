import type { Metadata } from "next";
import { Clock, Mail, MapPin, MessageCircle, Phone, User } from "lucide-react";
import { LegalPage } from "@/components/LegalPage";
import { business, formattedAddress } from "@/config/business";
import { publicEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Contact Us" };
const b = business;

export default function ContactPage() {
  const items = [
    { icon: User, label: "Owner", value: `${b.ownerLegalName} (${b.entityType})` },
    ...(b.supportEmail ? [{ icon: Mail, label: "Email", value: b.supportEmail, href: `mailto:${b.supportEmail}` }] : []),
    { icon: Phone, label: "Phone", value: b.supportPhone, href: `tel:${b.supportPhone.replace(/\s/g, "")}` },
    ...(publicEnv.whatsappNumber ? [{ icon: MessageCircle, label: "WhatsApp", value: publicEnv.whatsappNumber.replace(/^91(\d{5})(\d{5})$/, "+91 $1 $2"), href: `https://wa.me/${publicEnv.whatsappNumber}` }] : []),
    { icon: MapPin, label: "Location", value: formattedAddress() },
    { icon: Clock, label: "Support hours", value: b.supportHours },
  ];
  return (
    <LegalPage title="Contact Us">
      <p>Questions about your account, a payment or a refund? Reach us any of these ways. Please include your registered email and payment reference (VASTR-…) for payment queries.</p>
      <ul className="!list-none !pl-0">
        {items.map((it) => (
          <li key={it.label} className="card mb-3 flex items-start gap-3 p-4">
            <it.icon className="mt-0.5 h-5 w-5 shrink-0 text-gold" />
            <div>
              <p className="!mb-0 text-xs uppercase tracking-wide text-zinc-500">{it.label}</p>
              {"href" in it && it.href ? (
                <a href={it.href} className="text-zinc-100 underline decoration-gold/50">
                  {it.value}
                </a>
              ) : (
                <p className="!mb-0 text-zinc-100">{it.value}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </LegalPage>
  );
}
