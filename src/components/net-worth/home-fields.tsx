/** The home's fields, on the House page and in a first mortgage's form. */
import { FormField, FormInput } from "@/components/forms";
import type { Home } from "@/lib/pure/net-worth/home-value";

export type HomeForm = { purchasePrice: string; estimatedValue: string };

export const homeForm = (home: Home | null): HomeForm => ({
  purchasePrice: home?.purchasePrice ?? "",
  estimatedValue: home?.estimatedValue ?? "",
});

/** What the form saves: an empty estimate means the home is worth its purchase price. */
export const homeOf = (form: HomeForm): Home => ({
  purchasePrice: form.purchasePrice,
  estimatedValue: form.estimatedValue || null,
});

export function HomeFields({
  form,
  setForm,
}: {
  form: HomeForm;
  setForm: (form: HomeForm) => void;
}) {
  return (
    <>
      <FormField label="Home Purchase Price">
        <FormInput
          type="number"
          value={form.purchasePrice}
          onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
        />
      </FormField>
      <FormField label="Home Value Today">
        <FormInput
          type="number"
          value={form.estimatedValue}
          onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })}
          placeholder="Same as purchase price"
        />
      </FormField>
    </>
  );
}
