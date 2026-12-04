import Image from "next/image";
import type { ThemePref } from "@/lib/prefs";
import VisitorThemeSwitch from "./VisitorThemeSwitch";

/** The green bar for a link visitor (not signed in): the logo, which leads nowhere, and Light / Dark / Auto. */
export default function VisitorBar({ theme }: { theme: ThemePref }) {
  return (
    <header className="sticky top-0 z-20 bg-bar text-on-bar">
      <div className="mx-auto flex h-[60px] max-w-[1240px] items-center gap-4 px-8 max-[600px]:h-14 max-[600px]:pl-4 max-[600px]:pr-1.5">
        <Image
          src="/images/logos/wolthers-logo-off-white.svg"
          alt="Wolthers & Associates"
          width={140}
          height={30}
          priority
          unoptimized
          className="h-[30px] w-auto max-[600px]:h-[26px]"
        />
        <div className="ml-auto">
          <VisitorThemeSwitch initial={theme} />
        </div>
      </div>
    </header>
  );
}
