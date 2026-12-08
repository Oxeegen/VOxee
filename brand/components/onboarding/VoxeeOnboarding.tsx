import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Languages,
  Sparkles,
  Globe,
  KeyRound,
  Brain,
  Sliders,
  Keyboard,
  Zap as Rocket,
  ChevronLeft,
  ChevronRight,
  Check,
} from "@/components/icons";
import StepProgress from "@/components/ui/StepProgress";
import { Button } from "@/components/ui/button";
import { BRAND } from "@brand/config/brand";
import VoxeeAppIcon from "@brand/components/ui/VoxeeAppIcon";
import LanguageStep from "./steps/LanguageStep";
import WelcomeStep from "./steps/WelcomeStep";
import RegionStep, { type RegionChoice } from "./steps/RegionStep";
import ApiKeysStep from "./steps/ApiKeysStep";
import ModelsStep from "./steps/ModelsStep";
import PreferencesStep from "./steps/PreferencesStep";
import HotkeysStep from "./steps/HotkeysStep";
import TutorialStep from "./steps/TutorialStep";
import { getManagedOxeegenConfig } from "@brand/components/settings/brandManaged";

/**
 * First-run VOxee onboarding. When an administrator manages the Oxeegen
 * connection (VDI / MSI machine file), the setup has nothing left to ask: only
 * the feature tour is shown. Otherwise, the full setup wizard runs.
 */
export default function VoxeeOnboarding({ onComplete }: { onComplete: () => void }) {
  const [managed, setManaged] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void getManagedOxeegenConfig().then((c) => alive && setManaged(c.managed));
    return () => {
      alive = false;
    };
  }, []);
  if (managed === null) return <div className="h-screen bg-background" />;
  return managed ? <ManagedTour onComplete={onComplete} /> : <SetupWizard onComplete={onComplete} />;
}

/** Managed install: the tour alone, ending on Finish. */
function ManagedTour({ onComplete }: { onComplete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="h-screen flex flex-col bg-background text-foreground">
      <div className="px-6 pt-6 pb-4 border-b border-border/50">
        <div className="flex items-center gap-2">
          <VoxeeAppIcon className="w-5 h-5 rounded-[5px]" />
          <span className="text-sm font-semibold">{BRAND.productName}</span>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-lg mx-auto">
          <TutorialStep />
        </div>
      </div>
      <div className="px-6 py-4 border-t border-border/50 flex items-center justify-end">
        <Button size="sm" onClick={onComplete}>
          {t("brand.onboarding.finish", { defaultValue: "Finish" })}
          <Check className="w-4 h-4 ml-1" />
        </Button>
      </div>
    </div>
  );
}

/** Full setup wizard. Steps 2 (region) and 3 (a valid key) are required. */
function SetupWizard({ onComplete }: { onComplete: () => void }) {
  const { t } = useTranslation();
  const [currentStep, setCurrentStep] = useState(0);
  const [region, setRegion] = useState<RegionChoice | null>(null);
  const [keyValid, setKeyValid] = useState<{ us: boolean; eu: boolean }>({ us: false, eu: false });

  const steps = useMemo(
    () => [
      { id: "language", title: t("brand.onboarding.steps.language", { defaultValue: "Language" }), icon: Languages },
      { id: "welcome", title: t("brand.onboarding.steps.welcome", { defaultValue: "Welcome" }), icon: Sparkles },
      { id: "region", title: t("brand.onboarding.steps.region", { defaultValue: "Region" }), icon: Globe },
      { id: "keys", title: t("brand.onboarding.steps.keys", { defaultValue: "API keys" }), icon: KeyRound },
      { id: "models", title: t("brand.onboarding.steps.models", { defaultValue: "Models" }), icon: Brain },
      { id: "prefs", title: t("brand.onboarding.steps.prefs", { defaultValue: "Preferences" }), icon: Sliders },
      { id: "hotkeys", title: t("brand.onboarding.steps.hotkeys", { defaultValue: "Hotkeys" }), icon: Keyboard },
      { id: "tour", title: t("brand.onboarding.steps.tour", { defaultValue: "Tour" }), icon: Rocket },
    ],
    [t]
  );

  const step2Valid =
    region === "us"
      ? keyValid.us
      : region === "eu"
        ? keyValid.eu
        : region === "both"
          ? keyValid.us || keyValid.eu
          : false;

  // Steps 2 (region) and 3 (a valid key) are mandatory; others are skippable.
  const canProceed = currentStep === 2 ? region !== null : currentStep === 3 ? step2Valid : true;

  const isLast = currentStep === steps.length - 1;
  const next = () => (isLast ? onComplete() : setCurrentStep((s) => Math.min(s + 1, steps.length - 1)));
  const back = () => setCurrentStep((s) => Math.max(s - 1, 0));

  return (
    <div className="h-screen flex flex-col bg-background text-foreground">
      <div className="px-6 pt-6 pb-4 border-b border-border/50">
        <div className="flex items-center gap-2 mb-4">
          <VoxeeAppIcon className="w-5 h-5 rounded-[5px]" />
          <span className="text-sm font-semibold">{BRAND.productName}</span>
        </div>
        <StepProgress steps={steps} currentStep={currentStep} />
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-lg mx-auto">
          {currentStep === 0 && <LanguageStep />}
          {currentStep === 1 && <WelcomeStep />}
          {currentStep === 2 && <RegionStep region={region} setRegion={setRegion} />}
          {currentStep === 3 && <ApiKeysStep region={region} setKeyValid={setKeyValid} />}
          {currentStep === 4 && <ModelsStep />}
          {currentStep === 5 && <PreferencesStep />}
          {currentStep === 6 && <HotkeysStep />}
          {currentStep === 7 && <TutorialStep />}
        </div>
      </div>

      <div className="px-6 py-4 border-t border-border/50 flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={back} disabled={currentStep === 0}>
          <ChevronLeft className="w-4 h-4 mr-1" />
          {t("brand.onboarding.back", { defaultValue: "Back" })}
        </Button>
        <Button size="sm" onClick={next} disabled={!canProceed}>
          {isLast ? (
            <>
              {t("brand.onboarding.finish", { defaultValue: "Finish" })}
              <Check className="w-4 h-4 ml-1" />
            </>
          ) : (
            <>
              {t("brand.onboarding.next", { defaultValue: "Next" })}
              <ChevronRight className="w-4 h-4 ml-1" />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
