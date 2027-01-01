import { AppShell } from "@/components/studio/app-shell";
import { TagsManager } from "@/components/studio/tags-manager";

export default function SettingsPage() {
  return (
    <AppShell>
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight">Admin Settings</h1>
        <p className="text-sm text-muted-foreground">Manage asset and status tags, review webhook subscriptions, and find the agent API surface.</p>
      </div>
      <TagsManager />
    </AppShell>
  );
}
