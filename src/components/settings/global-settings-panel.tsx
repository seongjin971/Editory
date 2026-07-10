"use client";

import { ThemeSettingsSection } from "@/components/settings/theme-settings-section";
import { VoiceMicrophoneSettingsPanel } from "@/components/voice/VoiceMicrophoneSettingsPanel";
import { VoiceMicProvider } from "@/components/voice/voice-mic-context";
import { FOCUS_MVP } from "@/lib/feature-flags";

export function GlobalSettingsPanel() {
  return (
    <div className="space-y-5">
      <ThemeSettingsSection />
      {!FOCUS_MVP ? (
        <VoiceMicProvider>
          <VoiceMicrophoneSettingsPanel />
        </VoiceMicProvider>
      ) : null}
    </div>
  );
}
