import { AppShell } from "@/components/studio/app-shell";
import { Editor } from "@/components/editor/editor";

export default async function VideoEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AppShell fluid>
      <Editor videoId={id} />
    </AppShell>
  );
}
