import { AppShell } from "@/components/studio/app-shell";
import { ProjectsGrid } from "@/components/project/projects-grid";

export default function HomePage() {
  return (
    <AppShell>
      <ProjectsGrid />
    </AppShell>
  );
}
