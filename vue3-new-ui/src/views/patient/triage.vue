<template>
  <div class="app-container">
    <el-card>
      <div class="triage-content page-section">
        <h3 class="triage-title"
          ><el-icon><FirstAidKit /></el-icon> 请描述您的症状</h3
        >
        <el-input
          v-model="symptomText"
          type="textarea"
          :rows="4"
          placeholder="例如：我最近经常头痛、头晕，有时还会恶心..."
          maxlength="200"
          show-word-limit
        />
        <div class="page-actions">
          <el-button type="primary" @click="submitTriage" :loading="loading">
            <el-icon><Search /></el-icon> 智能导诊
          </el-button>
          <el-button @click="symptomText = ''">清空</el-button>
          <ai-action
            label="AI 预问诊"
            title="AI 导诊与预问诊"
            :disabled="emergency"
            :feature-keys="['conversational_triage', 'preconsultation']"
            initial-feature="preconsultation"
            :initial-input="{ question: symptomText }"
          />
        </div>
        <el-alert
          title="请选择症状，查询建议就诊科室。"
          description="如出现胸痛、呼吸困难、意识不清、大出血等情况，请立即前往急诊或拨打急救电话。"
          type="warning"
          show-icon
          :closable="false"
        />
        <el-alert
          v-if="emergency"
          title="可能存在急症风险"
          :description="emergencyMessage"
          type="error"
          show-icon
          :closable="false"
        />
        <section v-if="suggestions.length > 0" class="page-section">
          <h4 class="triage-section-title">推荐科室</h4>
          <div class="selection-list">
            <el-card v-for="(item, index) in suggestions" :key="index" shadow="never">
              <div class="selection-card-content">
                <div class="page-section triage-match">
                  <div class="triage-department">
                    <strong>{{ item.department }}</strong>
                    <el-tag v-if="index === 0" type="danger" size="small">最推荐</el-tag>
                    <el-tag v-else-if="index === 1" type="warning" size="small">次推荐</el-tag>
                  </div>
                  <div
                    v-if="item.matched_keywords && item.matched_keywords.length > 0"
                    class="triage-keywords text-muted"
                  >
                    <span>匹配症状:</span>
                    <el-tag
                      v-for="kw in item.matched_keywords"
                      :key="kw"
                      size="small"
                      type="success"
                      >{{ kw }}</el-tag
                    >
                  </div>
                  <div v-if="item.location" class="field-help">
                    位置: {{ item.location }}
                    <span v-if="item.phone"> | 电话: {{ item.phone }}</span>
                  </div>
                </div>
                <el-button
                  v-if="item.department_id"
                  type="primary"
                  @click="goAppointment(item.department_id)"
                  >去挂号</el-button
                >
              </div>
            </el-card>
          </div>
        </section>
        <section v-if="keywords.length > 0" class="page-section">
          <h4 class="triage-section-title">常见症状关键词（点击填入）</h4>
          <div class="triage-keywords symptom-keywords">
            <el-tag v-for="kw in displayedKeywords" :key="kw" @click="appendKeyword(kw)">{{
              kw
            }}</el-tag>
            <el-link
              v-if="keywords.length > 30"
              type="primary"
              @click="showAllKeywords = !showAllKeywords"
            >
              {{ showAllKeywords ? "收起" : "更多" }}
            </el-link>
          </div>
        </section>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from "vue";
import AiAction from "@/components/AIAction/index.vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { FirstAidKit, Search } from "@element-plus/icons-vue";
import { triageSuggest, getTriageKeywords } from "@/api/triage";

const router = useRouter();
const symptomText = ref("");
const loading = ref(false);
const suggestions = ref([]);
const keywords = ref([]);
const showAllKeywords = ref(false);
const emergency = ref(false);
const emergencyMessage = ref("");

const displayedKeywords = computed(() => {
  if (showAllKeywords.value) return keywords.value;
  return keywords.value.slice(0, 30);
});

const submitTriage = async () => {
  if (!symptomText.value.trim()) {
    ElMessage.warning("请输入症状描述");
    return;
  }
  loading.value = true;
  try {
    const res = await triageSuggest({ symptom: symptomText.value.trim() });
    if (res.code === 200) {
      suggestions.value = res.data.suggestions || [];
      emergency.value = Boolean(res.data.emergency);
      emergencyMessage.value = res.data.emergency_message || "";
      if (suggestions.value.length === 0) {
        ElMessage.info("未找到匹配科室，建议前往综合门诊或急诊科");
      }
    } else {
      ElMessage.error(res.msg || "导诊失败");
    }
  } catch (e) {
    ElMessage.error(e.msg || "导诊失败");
  }
  loading.value = false;
};

const appendKeyword = (kw) => {
  if (symptomText.value) {
    symptomText.value += "，" + kw;
  } else {
    symptomText.value = kw;
  }
};

const goAppointment = (deptId) => {
  router.push({ path: "/patient/appointment", query: { department_id: deptId } });
};

const loadKeywords = async () => {
  try {
    const res = await getTriageKeywords();
    if (res.code === 200) {
      keywords.value = res.data || [];
    }
  } catch (e) {
    // ignore
  }
};

onMounted(loadKeywords);
</script>

<style scoped>
.triage-content {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
}
.triage-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}
.triage-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}
.triage-department,
.triage-keywords {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.triage-match {
  gap: 8px;
}
.symptom-keywords .el-tag {
  cursor: pointer;
}
</style>
