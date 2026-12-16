import { LegalPage } from "@/components/seo/LegalPage";
import { CHAMPIONSHIP_RULES } from "@/lib/seo/legal";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Weekly Championship Rules",
  description: "The rules of OneGrasp's free Weekly Championship for students: who can enter, how the timed challenge works, scoring, fair play and how prizes are paid.",
  path: "/championship/rules",
});

/** Public, so parents and schools can read them before a student enters. */
export default function ChampionshipRulesPage() {
  return <LegalPage title="Weekly Championship rules" path="/championship/rules" body={CHAMPIONSHIP_RULES} />;
}
