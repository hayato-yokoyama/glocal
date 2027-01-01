import AppShell from "@/components/providers/AppShell";

export default function TopLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
