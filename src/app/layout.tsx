import "@/app/globals.css";
import { ColorSchemeScript, MantineProvider } from "@mantine/core";
import "@mantine/core/styles.css";
import { GoogleAnalytics } from "@next/third-parties/google";

export const metadata = {
  description: "ユーザーの評価の高さではなく、レビューの数の多さで場所を見つけることができる場所検索サイト",
  title: "Glocal | レビューの数で場所を見つける場所検索サイト",
};

/** ルートレイアウトを分けるとページ間の遷移がフルリロードになるため、全ページで1つを共有する */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja" data-mantine-color-scheme="light">
      {process.env.NODE_ENV === "production" && <GoogleAnalytics gaId={process.env.NEXT_PUBLIC_GA_ID || ""} />}
      <head>
        <ColorSchemeScript defaultColorScheme="light" />
      </head>
      <body>
        <MantineProvider theme={{ primaryColor: "cyan" }} defaultColorScheme="light">
          {children}
        </MantineProvider>
      </body>
    </html>
  );
}
