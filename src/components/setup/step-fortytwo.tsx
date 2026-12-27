'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircle2, ExternalLink } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NO_AUTOFILL, SecretField } from '@/components/secret-field';
import type { ActionFailure } from '@/app/[locale]/setup/actions';
import { useFrameMode, type StepApi } from './api';
import type { DraftView } from '@/lib/setup/draft';
import { redirectUrl } from '@/lib/setup/validate';
import { CopyField } from '@/components/events/copy-field';
import { Field, fieldError, useFailureText } from './fields';
import { StepFrame, type StepProps } from './step-frame';

const INTRA_APPS = 'https://profile.intra.42.fr/oauth/applications';

export function StepFortyTwo({
  api,
  view,
  onSaved,
  run,
  onNext,
  onBack,
}: StepProps & { api: StepApi; view: DraftView; onSaved: (patch: Partial<DraftView>) => void }) {
  const mode = useFrameMode();
  const t = useTranslations('setup.fortyTwo');
  const text = useFailureText();
  const [clientId, setClientId] = useState(view.clientId);
  const [clientSecret, setClientSecret] = useState('');
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [pending, start] = useTransition();

  const credentials = { clientId, clientSecret };

  async function save(): Promise<boolean> {
    const result = await run(api.verifyFortyTwo(credentials));
    if (!result.ok) {
      setFailure(result);
      return false;
    }
    setFailure(null);
    onSaved({
      clientId: clientId.trim(),
      hasClientSecret: true,
      credentialsVerified: true,
      credentialsSkipped: false,
    });
    if (mode === 'section') setClientSecret(''); // it is saved: the field closes
    onNext();
    return true;
  }

  function skip() {
    start(async () => {
      const result = await run(api.skipFortyTwoVerification(credentials));
      if (!result.ok) return setFailure(result);
      setFailure(null);
      onSaved({
        clientId: clientId.trim(),
        hasClientSecret: true,
        credentialsVerified: false,
        credentialsSkipped: true,
      });
      if (mode === 'section') setClientSecret(''); // it is saved: the field closes
      onNext();
    });
  }

  const changes = [clientId.trim() !== view.clientId, clientSecret !== ''].filter(Boolean).length;

  const instructions = (
    <>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-body">
        <li>{t('step1')}</li>
        <li>{t('step2')}</li>
        <li>{t('step3')}</li>
        <li>{t('step4')}</li>
        <li>{t('step5')}</li>
      </ol>
      <a
        href={INTRA_APPS}
        target="_blank"
        rel="noreferrer noopener"
        className={buttonVariants({ variant: 'outline', className: 'w-fit' })}
      >
        {t('openIntra')}
        <ExternalLink data-icon="inline-end" />
      </a>
    </>
  );

  // 42 could not be asked (or answered with something unexpected): the person may go on by hand.
  const unreachable = failure?.code === 'network' || failure?.code === 'rateLimited';

  return (
    <StepFrame
      title={t('title')}
      description={t(mode === 'section' ? 'descriptionSettings' : 'description')}
      onSubmit={() =>
        start(async () => {
          await save();
        })
      }
      save={save}
      changes={changes}
      onBack={onBack}
      pending={pending}
      nextLabel={pending ? t('verifying') : t('verify')}
      failure={failure && !unreachable ? failure : null}
    >
      {mode === 'section' ? (
        // On the settings page the guide is there if needed, not in the way of a form the owner knows.
        <details className="bg-muted/50 rounded-lg p-3">
          <summary className="cursor-pointer text-body-strong">{t('stepsTitle')}</summary>
          <div className="mt-3 flex flex-col gap-3">{instructions}</div>
        </details>
      ) : (
        <div className="bg-muted/50 flex flex-col gap-3 rounded-lg p-3">
          <p className="text-body-strong">{t('stepsTitle')}</p>
          {instructions}
        </div>
      )}

      <Field id="setup-redirect" label={t('redirectLabel')}>
        <CopyField
          id="setup-redirect"
          value={redirectUrl(view.addressUrl)}
          label={t('redirectCopy')}
        />
      </Field>

      <Field id="setup-uid" label={t('uidLabel')} error={fieldError(failure, 'clientId', text)}>
        <Input
          id="setup-uid"
          value={clientId}
          onChange={(event) => setClientId(event.target.value)}
          {...NO_AUTOFILL}
          aria-invalid={failure?.field === 'clientId'}
        />
      </Field>

      <SecretField
        id="setup-secret"
        label={t('secretLabel')}
        saved={view.hasClientSecret}
        tail={view.clientSecretTail}
        value={clientSecret}
        onChange={setClientSecret}
        error={fieldError(failure, 'clientSecret', text)}
        invalid={failure?.field === 'clientSecret'}
      />

      {view.credentialsVerified && !failure && (
        <p className="text-muted-foreground flex items-center gap-2 text-body" role="status">
          <CheckCircle2 className="size-4 text-green-600" aria-hidden="true" />
          {t('verified')}
        </p>
      )}

      {unreachable && failure && (
        <div
          role="alert"
          className="bg-destructive/10 flex flex-col gap-2 rounded-lg p-3 text-body"
        >
          <p className="font-semibold">{t('unreachableTitle')}</p>
          <p>{text(failure)}</p>
          <p>{t('unreachableBody')}</p>
          <Button
            type="button"
            variant="outline"
            onClick={skip}
            disabled={pending}
            className="w-fit"
          >
            {t('skip')}
          </Button>
        </div>
      )}
    </StepFrame>
  );
}
