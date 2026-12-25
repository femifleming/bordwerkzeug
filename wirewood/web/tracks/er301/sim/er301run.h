// The second half of the rig (see er301rig.h): the frame loop, which calls your process().
#pragma once
static RIG_CLASS *rig_obj = 0;
static float rig_frames[8][128];
static float rig_heard[128];
static int rig_at = 128;
static long rig_t = 0;
static long rig_subnormal = 0, rig_bad = 0, rig_count = 0;
static float rig_peak = 0;
static double rig_sq[4], rig_cross = 0;
static float rig_pk[4];

static void rig_ports(od::Object *o)
{
  printf("object:");
  printf(" inputs");
  for (int i = 0; i < o->getInputCount(); i++) printf(" [%s]", o->mInputs[i]->name().c_str());
  printf("; outputs");
  for (int i = 0; i < o->getOutputCount(); i++) printf(" [%s]", o->mOutputs[i]->name().c_str());
  printf("; parameters");
  for (int i = 0; i < o->getParameterCount(); i++) printf(" [%s=%g]", o->mParameters[i]->name().c_str(), o->mParameters[i]->value());
  printf("; options");
  for (int i = 0; i < o->getOptionCount(); i++) printf(" [%s=%d]", o->mOptions[i]->name().c_str(), o->mOptions[i]->value());
  printf("\n");
}

void render(float *out, long frames)
{
  if (!rig_obj)
  {
    rig_obj = rig_new();
    for (int k = 0; rig_inputs[k] && k < 8; k++)
    {
      od::Inlet *in = rig_obj->getInput(rig_inputs[k]);
      if (in) in->mpSource = rig_frames[k];
      else printf("rig: your object has no input called \"%s\"\n", rig_inputs[k]);
    }
    if (!rig_obj->getOutput(rig_output)) printf("rig: your object has no output called \"%s\"\n", rig_output);
    for (int i = 0; i < rig_obj->getOutputCount(); i++)
#ifdef RIG_ALL_OUTS
      rig_obj->mOutputs[i]->mConnected = true;
#else
      rig_obj->mOutputs[i]->mConnected = rig_obj->mOutputs[i]->name() == rig_output;
#endif
    rig_setup(rig_obj);
    rig_ports(rig_obj);
  }
  od::Outlet *heard = rig_obj->getOutput(rig_output);
  for (long i = 0; i < frames; i++)
  {
    if (rig_at == 128)
    {
      for (int k = 0; rig_inputs[k] && k < 8; k++)
        for (int j = 0; j < 128; j++) rig_frames[k][j] = rig_in(k, rig_t + j);
      rig_frame(rig_obj, rig_t);
      rig_obj->process();                       // what the ER-301 does 375 times a second
      for (int j = 0; j < 128; j++)
      {
        float x = heard ? heard->buffer()[j] : 0;
        if (x != x || x > 1e6f || x < -1e6f) { rig_bad++; x = 0; }
        else if (x != 0 && fabsf(x) < 1.17549435e-38f) rig_subnormal++;
        if (fabsf(x) > rig_peak) rig_peak = fabsf(x);
        rig_heard[j] = x;
      }
      // every outlet's level, and how alike the first two are (1: the same, 0: unrelated)
      for (int k = 0; k < rig_obj->getOutputCount() && k < 4; k++)
      {
        float *b = rig_obj->mOutputs[k]->buffer();
        for (int j = 0; j < 128; j++)
        {
          float x = b[j];
          if (x != x || x > 1e6f || x < -1e6f) continue;
          rig_sq[k] += (double)x * x;
          if (fabsf(x) > rig_pk[k]) rig_pk[k] = fabsf(x);
        }
      }
      if (rig_obj->getOutputCount() > 1)
      {
        float *a = rig_obj->mOutputs[0]->buffer(), *b = rig_obj->mOutputs[1]->buffer();
        for (int j = 0; j < 128; j++)
          if (a[j] == a[j] && b[j] == b[j] && fabsf(a[j]) < 1e6f && fabsf(b[j]) < 1e6f) rig_cross += (double)a[j] * b[j];
      }
#ifdef RIG_DRAW
      rig_draw(rig_obj, rig_fb, rig_t);
#endif
      rig_count++;
      rig_t += 128;
      rig_at = 0;
    }
    out[i] = rig_heard[rig_at++];
  }
  if (rig_t >= (long)(WW_SECONDS * SR))
  {
    static int said = 0;
    if (!said++)
    {
      printf("rig: %ld frames, peak %.3f, subnormal samples %ld, broken samples %ld\n", rig_count, rig_peak, rig_subnormal, rig_bad);
      double n = (double)rig_count * 128;
      for (int k = 0; k < rig_obj->getOutputCount() && k < 4; k++)
        printf("rig: outlet [%s] peak %.4f rms %.5f\n", rig_obj->mOutputs[k]->name().c_str(), rig_pk[k], sqrt(rig_sq[k] / (n > 0 ? n : 1)));
      if (rig_obj->getOutputCount() > 1 && rig_sq[0] > 0 && rig_sq[1] > 0) printf("rig: alike %.4f\n", rig_cross / sqrt(rig_sq[0] * rig_sq[1]));
    }
  }
}
