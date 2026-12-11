"use client";

import { useState } from "react";
import { useBranding } from "@/components/branding-provider";
import { LanguageSelector } from "@/components/language-selector";
import type { AuthShellProps } from "./types";

export function AuthShell({
  icon: Icon,
  title,
  description,
  children,
  footer,
  steps,
  hideHeading,
}: AuthShellProps) {
  const branding = useBranding();
  const [iconUrl, setIconUrl] = useState(branding.iconUrl);
  const [iconFailed, setIconFailed] = useState(false);
  const [brandingIconUrl, setBrandingIconUrl] = useState(branding.iconUrl);

  // Start over with the new icon whenever the branding icon changes.
  if (brandingIconUrl !== branding.iconUrl) {
    setBrandingIconUrl(branding.iconUrl);
    setIconUrl(branding.iconUrl);
    setIconFailed(false);
  }

  return (
    // The photo is an optional upload; the gradient under it shows when there is none.
    <div
      className="flex min-h-dvh flex-col justify-center bg-[#1e3a5f] bg-cover bg-center pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-neutral-900 sm:px-8 sm:py-8 lg:items-start lg:px-[5vw]"
      style={{ backgroundImage: "url(/api/branding/background), linear-gradient(135deg, #0f2742 0%, #1e4d7b 55%, #7fb0d9 100%)" }}
    >
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-white px-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-10 sm:min-h-0 sm:rounded-lg sm:px-12 sm:shadow-2xl lg:mx-0">
        <div className="flex justify-center">
          {iconFailed ? (
            <Icon className="h-14 w-14 text-blue-600" />
          ) : (
            <img
              src={iconUrl}
              onError={() => {
                if (iconUrl !== "/icon-96.png") setIconUrl("/icon-96.png");
                else setIconFailed(true);
              }}
              alt={branding.appName}
              className="h-24 w-full max-w-60 object-contain"
            />
          )}
        </div>

        <div className={hideHeading ? "sr-only" : "mt-6 text-center"}>
          <h1 className="text-xl font-medium text-neutral-950">{title}</h1>
          {description && <p className="mt-2 text-sm leading-6 text-neutral-600">{description}</p>}
        </div>

        {steps && (
          <div className="mt-6 flex flex-wrap justify-center gap-2 text-xs font-semibold">
            {steps.map((step, index) => (
              <span key={step.label} className="flex items-center gap-2">
                <span className={step.active ? "text-blue-700" : "text-neutral-500"}>
                  {index + 1} {step.label}
                </span>
                {index < steps.length - 1 && <span className="text-neutral-300">/</span>}
              </span>
            ))}
          </div>
        )}

        <div className="mt-8 w-full">{children}</div>
        {footer && <div className="mt-6 text-sm font-medium text-blue-700">{footer}</div>}

        <div className="mt-auto flex flex-col items-start gap-3 pt-10 text-xs text-neutral-500">
          <LanguageSelector variant="text" />
          <p suppressHydrationWarning>© {new Date().getFullYear()} {branding.appName}</p>
        </div>
      </main>
    </div>
  );
}
