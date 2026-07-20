import { MenuHomeDeferredClient } from "@/components/menu-home-deferred-client";
import { getMenuHomeDeferredIslandProps } from "@/lib/menus/menu-home-board-cache";

type Props = {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{ lang?: string }>;
};

/** 메뉴 홈 — SSR 목록·공지는 layout `MenuHomeEarlySsr`, 여기는 client island만 */
export default async function MenuHomePage({ params, searchParams }: Props) {
  const { tenant } = await params;
  const { lang } = await searchParams;
  const island = await getMenuHomeDeferredIslandProps(tenant, lang);

  if (island.empty) {
    return null;
  }

  return (
    <MenuHomeDeferredClient
      tenant={tenant}
      items={island.items}
      categories={island.categories}
      categoryLabels={island.categoryLabels}
    />
  );
}
