import { RefreshCw, TriangleAlert } from "lucide-react";
import { useState, type Dispatch } from "react";
import type { EpisodeAction } from "@/lib/episode-reducer";
import { getBatchAudioQueue } from "@/lib/scene";
import {
  describeVoice,
  isRecordedWithOtherVoice,
  resolveVoice,
} from "@/lib/voices";
import type { ChannelPreset, Episode } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";
import { Button, Note } from "./ui";
import { useVoices, VoiceSelect } from "./VoiceSelect";

/**
 * Panel Ήχου: «Φωνή Αφήγησης» του επεισοδίου και «Επαναδημιουργία ήχου σε όλες τις σκηνές».
 * Η επαναδημιουργία ζητά επιβεβαίωση όταν υπάρχει ήδη ήχος, γιατί τον αντικαθιστά.
 */
export const NarrationVoicePanel = ({
  episode,
  preset,
  rules,
  running,
  dispatch,
  onRegenerateAll,
}: {
  episode: Episode;
  preset: ChannelPreset;
  rules: readonly PronunciationRule[] | null;
  running: boolean;
  dispatch: Dispatch<EpisodeAction>;
  onRegenerateAll: () => void;
}) => {
  const { voices, source, hasElevenLabs, hasDefaultVoice, greekCount, notice } =
    useVoices();
  const [confirming, setConfirming] = useState(false);

  const channelVoice = resolveVoice({ preset }).voiceId;
  const queue = rules ? getBatchAudioQueue(episode.scenes, rules, { force: true }) : [];
  const withAudio = queue.filter((scene) => scene.audioUrl).length;
  const otherVoice = episode.scenes.filter((scene) =>
    isRecordedWithOtherVoice(scene, resolveVoice({ scene, episode, preset })),
  ).length;
  const sceneOverrides = episode.scenes.filter((scene) => scene.voiceId).length;

  const regenerate = () => {
    if (withAudio > 0 && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    onRegenerateAll();
  };

  return (
    <div className="space-y-3 border-t border-line pt-3" data-narration-voice>
      <VoiceSelect
        id="episode-voice"
        label="Φωνή Αφήγησης"
        hint={source === "account" ? "από τον λογαριασμό ElevenLabs" : undefined}
        value={episode.voiceId}
        inheritLabel={`Φωνή καναλιού (${describeVoice(channelVoice, voices)})`}
        voices={voices}
        onChange={(voiceId) => dispatch({ type: "set-voice", voiceId })}
        preview={{ inheritedVoiceId: channelVoice }}
      />
      {hasElevenLabs && source === "account" && !greekCount ? (
        <Note tone="muted">
          Ο λογαριασμός δεν έχει φωνή που να δηλώνει ελληνικά. Πρόσθεσε μια
          ελληνική φωνή από τη Voice Library του ElevenLabs στο «My Voices», ή
          γράψε τα IDs της στο <code>ELEVENLABS_GREEK_VOICE_IDS</code> του{" "}
          <code>.env.local</code>.
        </Note>
      ) : null}
      {!hasElevenLabs ? (
        <Note tone="muted">
          Χωρίς <code>ELEVENLABS_API_KEY</code> ο ήχος είναι δοκιμαστικός τόνος·
          η φωνή που διαλέγεις θα ακουστεί μόλις βάλεις κλειδί.
        </Note>
      ) : !hasDefaultVoice && !resolveVoice({ episode, preset }).voiceId ? (
        <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
          Δεν έχει οριστεί φωνή: διάλεξε μία εδώ ή βάλε{" "}
          <code>ELEVENLABS_VOICE_ID</code> στο <code>.env.local</code>.
        </Note>
      ) : null}
      {notice ? <Note tone="muted">{notice}</Note> : null}
      {sceneOverrides > 0 ? (
        <p className="text-xs text-muted">
          {sceneOverrides === 1
            ? "1 σκηνή έχει δική της φωνή"
            : `${sceneOverrides} σκηνές έχουν δική τους φωνή`}{" "}
          (στην κάρτα της σκηνής) και δεν αλλάζουν από εδώ.
        </p>
      ) : null}
      {otherVoice > 0 ? (
        <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
          {otherVoice === 1
            ? "1 σκηνή είναι ηχογραφημένη"
            : `${otherVoice} σκηνές είναι ηχογραφημένες`}{" "}
          με άλλη φωνή. Πάτησε «Επαναδημιουργία ήχου σε όλες τις σκηνές».
        </Note>
      ) : null}

      {confirming ? (
        <div
          className="space-y-2 rounded-lg border border-warn/60 p-3"
          role="alertdialog"
          aria-labelledby="regenerate-confirm"
        >
          <p id="regenerate-confirm" className="text-sm">
            Θα αντικατασταθεί ο ήχος σε {withAudio}{" "}
            {withAudio === 1 ? "σκηνή" : "σκηνές"} (σύνολο {queue.length}).
            Εικόνες, κείμενα, prompts και κάρτες μένουν ως έχουν.
            {hasElevenLabs ? " Θα χρεωθούν χαρακτήρες ElevenLabs." : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={regenerate}>
              Ναι, αντικατάσταση
            </Button>
            <Button onClick={() => setConfirming(false)}>Άκυρο</Button>
          </div>
        </div>
      ) : (
        <Button
          className="w-full"
          disabled={running || rules === null || queue.length === 0}
          onClick={regenerate}
        >
          <RefreshCw className="size-4" aria-hidden />
          Επαναδημιουργία ήχου σε όλες τις σκηνές
        </Button>
      )}
    </div>
  );
};
