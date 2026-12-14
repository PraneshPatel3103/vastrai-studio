import { ProfileProvider } from "@/components/ProfileProvider";
import { TopBar } from "@/components/TopBar";
import { InstallPrompt } from "@/components/InstallPrompt";
import { Footer } from "@/components/Footer";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProfileProvider>
      <TopBar />
      <main className="mx-auto min-h-[70dvh] max-w-5xl px-3 pb-24 pt-4">{children}</main>
      <Footer />
      <InstallPrompt />
    </ProfileProvider>
  );
}
