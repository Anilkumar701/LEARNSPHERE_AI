import { Amplify } from 'aws-amplify'
import type { AuthConfig } from '../types'

let configuredPoolId: string | null = null

export interface CognitoRuntimeConfig {
  region: string
  userPoolId: string
  clientId: string
}

export function resolveCognitoConfig(config: AuthConfig | null): CognitoRuntimeConfig | null {
  if (config?.provider === 'cognito' && config.cognito?.user_pool_id && config.cognito?.client_id) {
    return {
      region: config.cognito.region,
      userPoolId: config.cognito.user_pool_id,
      clientId: config.cognito.client_id,
    }
  }
  const envPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID as string | undefined
  const envClientId = import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined
  const envRegion = (import.meta.env.VITE_COGNITO_REGION as string | undefined) ?? 'ap-south-1'
  if (envPoolId && envClientId) {
    return { region: envRegion, userPoolId: envPoolId, clientId: envClientId }
  }
  return null
}

/**
 * Configures AWS Amplify Auth (`aws-amplify/auth`) once per User Pool.
 * Only public User Pool and App Client identifiers are used; no secrets ever
 * reach the browser bundle.
 */
export function ensureAmplifyConfigured(config: AuthConfig | null): boolean {
  const cognito = resolveCognitoConfig(config)
  if (!cognito) return false
  if (configuredPoolId === `${cognito.userPoolId}:${cognito.clientId}`) return true

  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: cognito.userPoolId,
        userPoolClientId: cognito.clientId,
        loginWith: {
          email: true,
        },
        signUpVerificationMethod: 'code',
      },
    },
  })
  configuredPoolId = `${cognito.userPoolId}:${cognito.clientId}`
  return true
}

export function isAmplifyConfigured(): boolean {
  return configuredPoolId !== null
}
