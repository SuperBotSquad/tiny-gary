import { AppShell } from "@/components/studio/app-shell";
import { ProjectHub } from "@/components/project/project-hub";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AppShell>
      <ProjectHub id={id} />
    </AppShell>
  );
}
