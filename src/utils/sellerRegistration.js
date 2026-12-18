// Registration is independent of whichever shop is selected in the seller menu.
// In particular, being staff in several shops does not make someone an owner.
export function sellerRegistrationState(eligibility, onboarding) {
  if (!eligibility) return 'unavailable';
  if (eligibility.canStart) return 'available';
  if (eligibility.reason === 'SELLER_ONBOARDING_ACTIVE_EXISTS') {
    if (eligibility.onboardingId !== onboarding?.id) return 'unavailable';
    if (['DRAFT', 'REJECTED'].includes(onboarding.status)) return 'draft';
    if (onboarding.status === 'PENDING_REVIEW') return 'pending';
  }
  return 'blocked';
}
