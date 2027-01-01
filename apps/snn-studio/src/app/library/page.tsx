import { AppShell } from "@/components/studio/app-shell";
import { MediaPool } from "@/components/media/media-pool";

export default function LibraryPage() {
  return (
    <AppShell>
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight">Global Workspace Library</h1>
        <p className="text-sm text-muted-foreground">
          Shared characters, brand logos, sonic branding and music beds available to every project.
        </p>
      </div>
      <MediaPool />
    </AppShell>
  );
}
