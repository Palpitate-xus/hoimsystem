import { nextTick, ref } from "vue";
import { ElMessage } from "element-plus";

export function useAuthSubmit(action) {
  const formRef = ref(null);
  const loading = ref(false);

  async function submit() {
    if (!formRef.value || loading.value) return;
    loading.value = true;
    try {
      const valid = await formRef.value.validate().catch(() => false);
      if (!valid) {
        await nextTick();
        formRef.value?.$el.querySelector(".el-form-item.is-error input")?.focus();
        return;
      }
      await action();
    } catch (error) {
      // The request interceptor already reports transport errors.
      if (!error?.isAxiosError) {
        ElMessage.error({ message: error?.message || "提交失败，请重试", grouping: true });
      }
    } finally {
      loading.value = false;
    }
  }

  return { formRef, loading, submit };
}
