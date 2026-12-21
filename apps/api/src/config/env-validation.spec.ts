import { parseOriginEntries, validateEnv } from './env-validation';

function omit<T extends Record<string, unknown>>(
  config: T,
  key: keyof T,
): Record<string, unknown> {
  const clone: Record<string, unknown> = { ...config };
  delete clone[key as string];
  return clone;
}

const TEST_MFA_KEY = 'zghUm6jv4icb3WT8MzKea1lMrsgir7rONaShtv10zdQ=';
const ZERO_MFA_KEY = Buffer.alloc(32, 0).toString('base64');
const RANDOM_MFA_KEY = '8ri/JBw+XjiGja6Ba+9DLZo1gLA51g74CIeb5nN2unA=';

describe('env-validation', () => {
  const originalEnv = { ...process.env };
  const originalNodeEnv = process.env.NODE_ENV;

  const validBaseConfig = {
    DATABASE_URL: 'postgres://localhost:5432/db',
    JWT_ACCESS_SECRET: 'a-real-access-secret',
    JWT_REFRESH_SECRET: 'a-real-refresh-secret',
    MFA_TOTP_ENCRYPTION_KEY: 'zghUm6jv4icb3WT8MzKea1lMrsgir7rONaShtv10zdQ=',
  };

  afterEach(() => {
    process.env = { ...originalEnv };
    process.env.NODE_ENV = originalNodeEnv;
  });

  describe('parseOriginEntries', () => {
    it('parses a single valid origin', () => {
      expect(parseOriginEntries('http://localhost:3000')).toEqual([
        'http://localhost:3000',
      ]);
    });

    it('parses multiple comma-separated origins and trims whitespace', () => {
      expect(
        parseOriginEntries(' http://localhost:3000 , http://localhost:3003 '),
      ).toEqual(['http://localhost:3000', 'http://localhost:3003']);
    });

    it('normalizes an origin that includes a path or trailing slash', () => {
      expect(parseOriginEntries('http://localhost:3000/some/path')).toEqual([
        'http://localhost:3000',
      ]);
    });

    it('drops blank entries produced by stray commas', () => {
      expect(parseOriginEntries('http://localhost:3000,,')).toEqual([
        'http://localhost:3000',
      ]);
    });

    it('drops unparsable entries and keeps valid ones', () => {
      expect(parseOriginEntries('not-a-url, http://localhost:3000')).toEqual([
        'http://localhost:3000',
      ]);
    });

    it('returns an empty array when every entry is invalid', () => {
      expect(parseOriginEntries('not-a-url, also not one')).toEqual([]);
    });

    it('returns an empty array for a blank string', () => {
      expect(parseOriginEntries('')).toEqual([]);
    });
  });

  describe('validateEnv', () => {
    it('skips all validation under NODE_ENV=test, even with missing vars', () => {
      process.env.NODE_ENV = 'test';
      expect(validateEnv({})).toEqual({});
    });

    it('still skips validation under NODE_ENV=test with a placeholder Paystack key (TTW-248)', () => {
      process.env.NODE_ENV = 'test';
      const config = { PAYSTACK_SECRET_KEY: 'your-paystack-secret-key' };
      expect(validateEnv(config)).toEqual(config);
    });

    describe('PAYSTACK_CHANNELS (TTW-259)', () => {
      beforeEach(() => {
        process.env.NODE_ENV = 'development';
      });

      it.each([undefined, '', 'card', 'card, bank_transfer'])(
        'accepts %p',
        (value) => {
          expect(() =>
            validateEnv({ ...validBaseConfig, PAYSTACK_CHANNELS: value }),
          ).not.toThrow();
        },
      );

      it('refuses an unknown channel name', () => {
        expect(() =>
          validateEnv({ ...validBaseConfig, PAYSTACK_CHANNELS: 'card,carte' }),
        ).toThrow('PAYSTACK_CHANNELS');
      });
    });

    describe('ADMIN_APP_URL (TTW-315)', () => {
      beforeEach(() => {
        process.env.NODE_ENV = 'development';
      });

      it('may be left unset: the link falls back to the first admin origin', () => {
        expect(validateEnv(validBaseConfig)).toEqual(validBaseConfig);
      });

      it('accepts an http(s) URL', () => {
        const config = {
          ...validBaseConfig,
          ADMIN_APP_URL: 'https://admin.example.com',
        };
        expect(validateEnv(config)).toEqual(config);
      });

      it.each(['nope', 'ftp://admin.example.com', '/auth'])(
        'rejects %s',
        (value) => {
          expect(() =>
            validateEnv({ ...validBaseConfig, ADMIN_APP_URL: value }),
          ).toThrow(
            'Environment variable ADMIN_APP_URL must be a valid http(s) absolute URL',
          );
        },
      );
    });

    describe('named environments such as staging (TTW-100)', () => {
      beforeEach(() => {
        process.env.NODE_ENV = 'staging';
      });

      it('requires API_PUBLIC_URL, there is no local fallback there', () => {
        expect(() => validateEnv(validBaseConfig)).toThrow(
          'Missing required environment variable: API_PUBLIC_URL',
        );
      });

      it('passes with a valid API_PUBLIC_URL', () => {
        const config = {
          ...validBaseConfig,
          API_PUBLIC_URL: 'https://api.staging.example.com/v1',
        };
        expect(validateEnv(config)).toEqual(config);
      });

      it('does not require PAYSTACK_SECRET_KEY, nor reject a placeholder one (TTW-248)', () => {
        const config = {
          ...validBaseConfig,
          API_PUBLIC_URL: 'https://api.staging.example.com/v1',
        };
        expect(validateEnv(config)).toEqual(config);
        const withPlaceholder = {
          ...config,
          PAYSTACK_SECRET_KEY: 'PLACEHOLDER_PAYSTACK_SECRET_KEY',
        };
        expect(validateEnv(withPlaceholder)).toEqual(withPlaceholder);
      });

      it('rejects an API_PUBLIC_URL that is not an http(s) URL', () => {
        expect(() =>
          validateEnv({ ...validBaseConfig, API_PUBLIC_URL: 'nope' }),
        ).toThrow(
          'Environment variable API_PUBLIC_URL must be a valid http(s) absolute URL',
        );
      });
    });

    describe('non-test, non-production (e.g. development)', () => {
      beforeEach(() => {
        process.env.NODE_ENV = 'development';
      });

      it('passes through a config with all required vars present', () => {
        expect(validateEnv(validBaseConfig)).toEqual(validBaseConfig);
      });

      it('does not require PAYSTACK_SECRET_KEY, nor reject a placeholder one (TTW-248)', () => {
        expect(validateEnv(validBaseConfig)).toEqual(validBaseConfig);
        const withPlaceholder = {
          ...validBaseConfig,
          PAYSTACK_SECRET_KEY: 'your-paystack-secret-key',
        };
        expect(validateEnv(withPlaceholder)).toEqual(withPlaceholder);
      });

      it('throws when a required var is missing', () => {
        expect(() =>
          validateEnv(omit(validBaseConfig, 'DATABASE_URL')),
        ).toThrow('Missing required environment variable: DATABASE_URL');
      });

      it('throws when a required var is blank', () => {
        expect(() =>
          validateEnv({ ...validBaseConfig, JWT_ACCESS_SECRET: '   ' }),
        ).toThrow('Missing required environment variable: JWT_ACCESS_SECRET');
      });

      it('throws when a required var is a forbidden placeholder value', () => {
        expect(() =>
          validateEnv({ ...validBaseConfig, JWT_ACCESS_SECRET: 'secret' }),
        ).toThrow(
          'Environment variable JWT_ACCESS_SECRET must be set to a secure value, not a placeholder',
        );
      });

      it('does not require the production-only Origin allowlist vars', () => {
        expect(validateEnv(validBaseConfig)).toEqual(validBaseConfig);
      });

      it('throws when MFA_TOTP_ENCRYPTION_KEY is missing', () => {
        expect(() =>
          validateEnv(omit(validBaseConfig, 'MFA_TOTP_ENCRYPTION_KEY')),
        ).toThrow(
          'Missing required environment variable: MFA_TOTP_ENCRYPTION_KEY',
        );
      });

      it('throws when MFA_TOTP_ENCRYPTION_KEY is not 32 decoded bytes', () => {
        expect(() =>
          validateEnv({
            ...validBaseConfig,
            MFA_TOTP_ENCRYPTION_KEY: 'dG9vLXNob3J0',
          }),
        ).toThrow(
          'Environment variable MFA_TOTP_ENCRYPTION_KEY must decode to exactly 32 bytes',
        );
      });

      it.each([
        ['the committed test key', TEST_MFA_KEY],
        ['32 zero bytes', ZERO_MFA_KEY],
      ])('still accepts %s outside production (TTW-180)', (_label, key) => {
        const config = { ...validBaseConfig, MFA_TOTP_ENCRYPTION_KEY: key };
        expect(validateEnv(config)).toEqual(config);
      });
    });

    describe('production', () => {
      const validProductionConfig = {
        ...validBaseConfig,
        // A fresh key: the committed test key is refused in production.
        MFA_TOTP_ENCRYPTION_KEY: RANDOM_MFA_KEY,
        AUTH_ADMIN_ORIGINS: 'https://admin.example.com',
        AUTH_CUSTOMER_ORIGINS: 'https://shop.example.com',
        CLAMAV_HOST: 'clamav.internal',
        DESIGN_SHARE_PUBLIC_ORIGIN: 'https://app.example.com',
        API_PUBLIC_URL: 'https://api.example.com/v1',
        NOTIFICATION_UNSUBSCRIBE_SECRET: 'dedicated-unsubscribe-secret',
        MAIL_HOST: 'smtp.example.com',
        MAIL_USER: 'apikey',
        MAIL_PASSWORD: 'a-real-mail-password',
        MAIL_FROM: '"Tamiym" <noreply@mail.example.com>',
        PAYSTACK_SECRET_KEY: 'sk_live_a_real_paystack_secret',
        SIGNUP_CODE_HMAC_KEY: 'a-dedicated-signup-code-hmac-key-0123456789',
      };

      beforeEach(() => {
        process.env.NODE_ENV = 'production';
      });

      it('passes through a fully valid production config', () => {
        expect(validateEnv(validProductionConfig)).toEqual(
          validProductionConfig,
        );
      });

      describe('private bucket for customer uploads (TTW-099)', () => {
        const withStorage = {
          ...validProductionConfig,
          S3_BUCKET: 'tamiym-derived',
          S3_PRIVATE_BUCKET: 'tamiym-originals',
        };

        it('accepts storage with a distinct private bucket', () => {
          expect(validateEnv(withStorage)).toEqual(withStorage);
        });

        it('refuses storage configured without a private bucket', () => {
          expect(() =>
            validateEnv(omit(withStorage, 'S3_PRIVATE_BUCKET')),
          ).toThrow(
            'Missing required production environment variable: S3_PRIVATE_BUCKET',
          );
        });

        it('refuses a private bucket that is the public one', () => {
          expect(() =>
            validateEnv({
              ...withStorage,
              S3_PRIVATE_BUCKET: 'tamiym-derived',
            }),
          ).toThrow(
            /S3_PRIVATE_BUCKET must be a different bucket from S3_BUCKET/,
          );
        });

        it('refuses a secrets-template placeholder as private bucket', () => {
          expect(() =>
            validateEnv({
              ...withStorage,
              S3_PRIVATE_BUCKET: 'PLACEHOLDER_S3_PRIVATE_BUCKET',
            }),
          ).toThrow(/S3_PRIVATE_BUCKET must be set to a real value/);
        });
      });

      describe('public MFA encryption keys (TTW-180)', () => {
        it.each([
          ['the committed test key', TEST_MFA_KEY],
          [
            'the committed test key with surrounding whitespace',
            `  ${TEST_MFA_KEY}\n`,
          ],
          ['32 zero bytes', ZERO_MFA_KEY],
          [
            '32 identical non-zero bytes',
            Buffer.alloc(32, 0x41).toString('base64'),
          ],
        ])('refuses %s', (_label, key) => {
          expect(() =>
            validateEnv({
              ...validProductionConfig,
              MFA_TOTP_ENCRYPTION_KEY: key,
            }),
          ).toThrow(/MFA_TOTP_ENCRYPTION_KEY.*openssl rand -base64 32/);
        });

        it('does not print the key value in the error', () => {
          let message = '';
          try {
            validateEnv({
              ...validProductionConfig,
              MFA_TOTP_ENCRYPTION_KEY: TEST_MFA_KEY,
            });
          } catch (error) {
            message = (error as Error).message;
          }
          expect(message).not.toBe('');
          expect(message).not.toContain(TEST_MFA_KEY);
          expect(message).not.toContain(TEST_MFA_KEY.slice(0, 12));
        });

        it('accepts a random 32-byte key', () => {
          expect(validateEnv(validProductionConfig)).toEqual(
            validProductionConfig,
          );
        });
      });

      describe('sign-up code key (TTW-254)', () => {
        it('throws when SIGNUP_CODE_HMAC_KEY is missing', () => {
          expect(() =>
            validateEnv(omit(validProductionConfig, 'SIGNUP_CODE_HMAC_KEY')),
          ).toThrow(
            'Missing required production environment variable: SIGNUP_CODE_HMAC_KEY',
          );
        });

        it('throws when SIGNUP_CODE_HMAC_KEY is shorter than 32 characters, without echoing it', () => {
          const run = () =>
            validateEnv({
              ...validProductionConfig,
              SIGNUP_CODE_HMAC_KEY: 'too-short-key',
            });
          expect(run).toThrow(
            'Environment variable SIGNUP_CODE_HMAC_KEY must be at least 32 characters',
          );
          expect(run).not.toThrow(/too-short-key/);
        });
      });

      it('throws when NOTIFICATION_UNSUBSCRIBE_SECRET is missing', () => {
        expect(() =>
          validateEnv(
            omit(validProductionConfig, 'NOTIFICATION_UNSUBSCRIBE_SECRET'),
          ),
        ).toThrow(
          'Missing required production environment variable: NOTIFICATION_UNSUBSCRIBE_SECRET',
        );
      });

      describe('Paystack secret key (TTW-248)', () => {
        it('throws when PAYSTACK_SECRET_KEY is missing', () => {
          expect(() =>
            validateEnv(omit(validProductionConfig, 'PAYSTACK_SECRET_KEY')),
          ).toThrow(
            'Missing required production environment variable: PAYSTACK_SECRET_KEY',
          );
        });

        it.each(['', '   '])(
          'throws when PAYSTACK_SECRET_KEY is blank (%j)',
          (blank) => {
            expect(() =>
              validateEnv({
                ...validProductionConfig,
                PAYSTACK_SECRET_KEY: blank,
              }),
            ).toThrow(
              'Missing required production environment variable: PAYSTACK_SECRET_KEY',
            );
          },
        );

        it.each([
          'PLACEHOLDER_PAYSTACK_SECRET_KEY',
          ' placeholder_paystack_secret_key ',
          'your-paystack-secret-key',
          'Your-Paystack-Secret-Key',
          'secret',
        ])('throws when PAYSTACK_SECRET_KEY is the placeholder %j', (value) => {
          expect(() =>
            validateEnv({
              ...validProductionConfig,
              PAYSTACK_SECRET_KEY: value,
            }),
          ).toThrow(
            'Environment variable PAYSTACK_SECRET_KEY must be set to a real value, not a placeholder',
          );
        });

        it('never echoes the key value in the error message', () => {
          let message = '';
          try {
            validateEnv({
              ...validProductionConfig,
              PAYSTACK_SECRET_KEY: 'PLACEHOLDER_PAYSTACK_SECRET_KEY',
            });
          } catch (error) {
            message = (error as Error).message;
          }
          expect(message).not.toBe('');
          expect(message).not.toContain('PLACEHOLDER_PAYSTACK_SECRET_KEY');
        });

        it('accepts a real-looking key', () => {
          expect(validateEnv(validProductionConfig)).toEqual(
            validProductionConfig,
          );
        });
      });

      it('throws when CLAMAV_HOST is missing', () => {
        expect(() =>
          validateEnv(omit(validProductionConfig, 'CLAMAV_HOST')),
        ).toThrow(
          'Missing required production environment variable: CLAMAV_HOST',
        );
      });

      it('throws when DESIGN_SHARE_PUBLIC_ORIGIN is invalid', () => {
        expect(() =>
          validateEnv({
            ...validProductionConfig,
            DESIGN_SHARE_PUBLIC_ORIGIN: 'not-a-url',
          }),
        ).toThrow(
          'Environment variable DESIGN_SHARE_PUBLIC_ORIGIN must be a valid http(s) absolute URL',
        );
      });

      it('throws when API_PUBLIC_URL is missing (TTW-100)', () => {
        expect(() =>
          validateEnv(omit(validProductionConfig, 'API_PUBLIC_URL')),
        ).toThrow(
          'Missing required production environment variable: API_PUBLIC_URL',
        );
      });

      it.each(['not-a-url', 'ftp://api.example.com/v1', '/v1'])(
        'throws when API_PUBLIC_URL is %s (TTW-100)',
        (value) => {
          expect(() =>
            validateEnv({ ...validProductionConfig, API_PUBLIC_URL: value }),
          ).toThrow(
            'Environment variable API_PUBLIC_URL must be a valid http(s) absolute URL',
          );
        },
      );

      it('throws when VIRUS_SCANNER=deterministic in production', () => {
        expect(() =>
          validateEnv({
            ...validProductionConfig,
            VIRUS_SCANNER: 'deterministic',
          }),
        ).toThrow(/deterministic is forbidden in production/);
      });

      it('throws when VIRUS_SCANNER=unavailable in production', () => {
        expect(() =>
          validateEnv({
            ...validProductionConfig,
            VIRUS_SCANNER: 'unavailable',
          }),
        ).toThrow(/unavailable is forbidden in production/);
      });

      it('throws when PAYOUT_BANK_RESOLUTION_MODE=stub in production', () => {
        expect(() =>
          validateEnv({
            ...validProductionConfig,
            PAYOUT_BANK_RESOLUTION_MODE: 'stub',
          }),
        ).toThrow(
          /PAYOUT_BANK_RESOLUTION_MODE must be live \(or unset\) in production/,
        );
      });

      it('throws when PAYOUT_BANK_RESOLUTION_MODE is a non-live typo in production', () => {
        expect(() =>
          validateEnv({
            ...validProductionConfig,
            PAYOUT_BANK_RESOLUTION_MODE: 'off',
          }),
        ).toThrow(
          /PAYOUT_BANK_RESOLUTION_MODE must be live \(or unset\) in production/,
        );
      });

      it('throws when AUTH_ADMIN_ORIGINS is missing', () => {
        expect(() =>
          validateEnv(omit(validProductionConfig, 'AUTH_ADMIN_ORIGINS')),
        ).toThrow(
          'Missing required production environment variable: AUTH_ADMIN_ORIGINS',
        );
      });

      it('throws when AUTH_CUSTOMER_ORIGINS is missing', () => {
        expect(() =>
          validateEnv(omit(validProductionConfig, 'AUTH_CUSTOMER_ORIGINS')),
        ).toThrow(
          'Missing required production environment variable: AUTH_CUSTOMER_ORIGINS',
        );
      });

      it('throws when AUTH_ADMIN_ORIGINS is blank', () => {
        expect(() =>
          validateEnv({ ...validProductionConfig, AUTH_ADMIN_ORIGINS: '   ' }),
        ).toThrow(
          'Missing required production environment variable: AUTH_ADMIN_ORIGINS',
        );
      });

      it('throws when AUTH_CUSTOMER_ORIGINS is blank', () => {
        expect(() =>
          validateEnv({
            ...validProductionConfig,
            AUTH_CUSTOMER_ORIGINS: '',
          }),
        ).toThrow(
          'Missing required production environment variable: AUTH_CUSTOMER_ORIGINS',
        );
      });

      it('throws when AUTH_ADMIN_ORIGINS contains no valid origin URL', () => {
        expect(() =>
          validateEnv({
            ...validProductionConfig,
            AUTH_ADMIN_ORIGINS: 'not-a-url',
          }),
        ).toThrow(
          'Environment variable AUTH_ADMIN_ORIGINS must contain at least one valid origin URL',
        );
      });

      it('throws when AUTH_CUSTOMER_ORIGINS contains no valid origin URL', () => {
        expect(() =>
          validateEnv({
            ...validProductionConfig,
            AUTH_CUSTOMER_ORIGINS: 'not-a-url, also-not-one',
          }),
        ).toThrow(
          'Environment variable AUTH_CUSTOMER_ORIGINS must contain at least one valid origin URL',
        );
      });

      it('still enforces the base required vars and placeholder check', () => {
        expect(() =>
          validateEnv({
            ...validProductionConfig,
            JWT_REFRESH_SECRET: 'secret',
          }),
        ).toThrow(
          'Environment variable JWT_REFRESH_SECRET must be set to a secure value, not a placeholder',
        );
      });

      it('accepts multiple comma-separated origins for a surface allowlist', () => {
        const config = {
          ...validProductionConfig,
          AUTH_ADMIN_ORIGINS:
            'https://admin.example.com,https://admin2.example.com',
        };
        expect(validateEnv(config)).toEqual(config);
      });

      describe('mail settings (TTW-085)', () => {
        const mailKeys = [
          'MAIL_HOST',
          'MAIL_USER',
          'MAIL_PASSWORD',
          'MAIL_FROM',
        ] as const;

        it.each(mailKeys)('throws when %s is missing', (key) => {
          expect(() => validateEnv(omit(validProductionConfig, key))).toThrow(
            `Missing required production environment variable: ${key}`,
          );
        });

        it.each(mailKeys)('throws when %s is blank', (key) => {
          expect(() =>
            validateEnv({ ...validProductionConfig, [key]: '   ' }),
          ).toThrow(`Missing required production environment variable: ${key}`);
        });

        it.each([
          'localhost',
          ' LOCALHOST ',
          'mail.localhost',
          '127.0.0.1',
          '127.1.2.3',
          '::1',
          '[::1]',
          '0.0.0.0',
          'localhost.',
          '127.1',
          '0',
          '::',
          '0:0:0:0:0:0:0:1',
          '::ffff:127.0.0.1',
          '[::ffff:127.0.0.1]',
        ])('throws when MAIL_HOST points at the local machine (%p)', (host) => {
          expect(() =>
            validateEnv({ ...validProductionConfig, MAIL_HOST: host }),
          ).toThrow(
            'Environment variable MAIL_HOST must name a real mail server in production, not the local machine',
          );
        });

        it.each(mailKeys)(
          'throws when %s is left as a secrets-template placeholder',
          (key) => {
            expect(() =>
              validateEnv({
                ...validProductionConfig,
                [key]: `PLACEHOLDER_${key}`,
              }),
            ).toThrow(
              `Environment variable ${key} must be set to a real value, not a placeholder`,
            );
          },
        );

        it('rejects a placeholder regardless of case', () => {
          expect(() =>
            validateEnv({
              ...validProductionConfig,
              MAIL_HOST: 'placeholder_mail_host',
            }),
          ).toThrow(
            'Environment variable MAIL_HOST must be set to a real value, not a placeholder',
          );
        });

        it('never echoes the mail password in the error message', () => {
          const password = 'PLACEHOLDER-but-actually-sensitive-value';
          let message = '';
          try {
            validateEnv({ ...validProductionConfig, MAIL_PASSWORD: password });
          } catch (error) {
            message = (error as Error).message;
          }
          expect(message).toContain('MAIL_PASSWORD');
          expect(message).not.toContain(password);
        });

        it('accepts a real mail host whose name merely contains "localhost"', () => {
          const config = {
            ...validProductionConfig,
            MAIL_HOST: 'localhost-relay.example.com',
          };
          expect(validateEnv(config)).toEqual(config);
        });
      });
    });

    describe('mail settings outside production (TTW-085)', () => {
      beforeEach(() => {
        process.env.NODE_ENV = 'development';
      });

      it('does not require any mail setting in development', () => {
        expect(validateEnv(validBaseConfig)).toEqual(validBaseConfig);
      });

      it('still accepts a localhost mail catcher in development', () => {
        const config = {
          ...validBaseConfig,
          MAIL_HOST: 'localhost',
          MAIL_PORT: '1025',
        };
        expect(validateEnv(config)).toEqual(config);
      });

      it('still skips mail validation under NODE_ENV=test', () => {
        process.env.NODE_ENV = 'test';
        const config = { MAIL_HOST: 'localhost' };
        expect(validateEnv(config)).toEqual(config);
      });
    });
  });
});
