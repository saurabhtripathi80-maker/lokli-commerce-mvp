-- Structured business onboarding configuration shared by supplier and manufacturer organisations.
alter table public.supplier_onboarding_details
  add column if not exists connection_model text not null default 'admin_assigned',
  add column if not exists dispatch_responsibility text not null default 'self_dispatch';

alter table public.supplier_onboarding_details
  drop constraint if exists supplier_onboarding_details_business_type_check,
  add constraint supplier_onboarding_details_business_type_check
    check (business_type is null or business_type in ('manufacturer','distributor_supplier','manufacturer_distributor'));

alter table public.supplier_onboarding_details
  drop constraint if exists supplier_onboarding_details_connection_model_check,
  add constraint supplier_onboarding_details_connection_model_check
    check (connection_model in ('direct_retailers','through_distributors','both','admin_assigned'));

alter table public.supplier_onboarding_details
  drop constraint if exists supplier_onboarding_details_dispatch_responsibility_check,
  add constraint supplier_onboarding_details_dispatch_responsibility_check
    check (dispatch_responsibility in ('self_dispatch','assigned_distributor'));

comment on column public.supplier_onboarding_details.business_type is
  'Admin onboarding business capability: manufacturer, distributor_supplier, or manufacturer_distributor.';
comment on column public.supplier_onboarding_details.connection_model is
  'Business relationship policy: direct_retailers, through_distributors, both, or admin_assigned.';
comment on column public.supplier_onboarding_details.dispatch_responsibility is
  'Operational dispatch responsibility: self_dispatch or assigned_distributor.';
