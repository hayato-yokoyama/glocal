import Header from "@/components/header/Header";
import { Space } from "@mantine/core";

export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-screen-xl px-4">
      <Header />
      <Space h="md" />
      <main>{children}</main>
    </div>
  );
}
