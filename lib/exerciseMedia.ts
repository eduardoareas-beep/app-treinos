// Mapeamento NOME (pt-BR, igual ao de lib/exercisesSeed.ts) -> fotos reais
// locais em public/exercises/, baixadas do dataset público free-exercise-db
// (Unlicense / domínio público, github.com/yuhonas/free-exercise-db). "image" = posição inicial
// (0.jpg), "image2" = posição final (1.jpg) — usadas para animar o
// movimento em ExerciseDemo.
//
// Nem todo exercício de EXERCISES_SEED tem correspondência boa no dataset;
// os que não têm simplesmente não aparecem aqui, e ExerciseThumb cai para a
// ilustração por grupo muscular quando não há image_url.
export const EXERCISE_MEDIA: Record<
  string,
  { image: string; image2: string | null }
> = {
  "Abdominal infra": { image: "/exercises/Hanging_Leg_Raise/0.jpg", image2: "/exercises/Hanging_Leg_Raise/1.jpg" },
  "Abdominal oblíquo": { image: "/exercises/Barbell_Side_Bend/0.jpg", image2: "/exercises/Barbell_Side_Bend/1.jpg" },
  "Abdominal supra": { image: "/exercises/Crunches/0.jpg", image2: "/exercises/Crunches/1.jpg" },
  "Afundo (passada)": { image: "/exercises/Barbell_Lunge/0.jpg", image2: "/exercises/Barbell_Lunge/1.jpg" },
  "Agachamento búlgaro": { image: "/exercises/Split_Squat_with_Dumbbells/0.jpg", image2: "/exercises/Split_Squat_with_Dumbbells/1.jpg" },
  "Agachamento livre": { image: "/exercises/Barbell_Full_Squat/0.jpg", image2: "/exercises/Barbell_Full_Squat/1.jpg" },
  "Bicicleta ergométrica": { image: "/exercises/Bicycling/0.jpg", image2: "/exercises/Bicycling/1.jpg" },
  "Cadeira abdutora": { image: "/exercises/Thigh_Abductor/0.jpg", image2: "/exercises/Thigh_Abductor/1.jpg" },
  "Cadeira extensora": { image: "/exercises/Leg_Extensions/0.jpg", image2: "/exercises/Leg_Extensions/1.jpg" },
  "Cadeira flexora": { image: "/exercises/Lying_Leg_Curls/0.jpg", image2: "/exercises/Lying_Leg_Curls/1.jpg" },
  "Crossover no cabo (polia)": { image: "/exercises/Cable_Crossover/0.jpg", image2: "/exercises/Cable_Crossover/1.jpg" },
  "Crucifixo com halteres": { image: "/exercises/Dumbbell_Flyes/0.jpg", image2: "/exercises/Dumbbell_Flyes/1.jpg" },
  "Desenvolvimento com barra (militar)": { image: "/exercises/Standing_Military_Press/0.jpg", image2: "/exercises/Standing_Military_Press/1.jpg" },
  "Desenvolvimento com halteres": { image: "/exercises/Seated_Dumbbell_Press/0.jpg", image2: "/exercises/Seated_Dumbbell_Press/1.jpg" },
  "Elevação frontal com halteres": { image: "/exercises/Front_Dumbbell_Raise/0.jpg", image2: "/exercises/Front_Dumbbell_Raise/1.jpg" },
  "Elevação lateral com halteres": { image: "/exercises/Seated_Side_Lateral_Raise/0.jpg", image2: "/exercises/Seated_Side_Lateral_Raise/1.jpg" },
  "Elevação pélvica (hip thrust)": { image: "/exercises/Barbell_Hip_Thrust/0.jpg", image2: "/exercises/Barbell_Hip_Thrust/1.jpg" },
  "Esteira": { image: "/exercises/Jogging_Treadmill/0.jpg", image2: "/exercises/Jogging_Treadmill/1.jpg" },
  "Flexão de braço (push-up)": { image: "/exercises/Push-Up_Wide/0.jpg", image2: "/exercises/Push-Up_Wide/1.jpg" },
  "Glúteo no cabo (coice no cabo)": { image: "/exercises/One-Legged_Cable_Kickback/0.jpg", image2: "/exercises/One-Legged_Cable_Kickback/1.jpg" },
  "Kettlebell swing": { image: "/exercises/One-Arm_Kettlebell_Swings/0.jpg", image2: "/exercises/One-Arm_Kettlebell_Swings/1.jpg" },
  "Leg press": { image: "/exercises/Leg_Press/0.jpg", image2: "/exercises/Leg_Press/1.jpg" },
  "Levantamento terra (deadlift)": { image: "/exercises/Barbell_Deadlift/0.jpg", image2: "/exercises/Barbell_Deadlift/1.jpg" },
  "Mergulho no banco (bench dip)": { image: "/exercises/Bench_Dips/0.jpg", image2: "/exercises/Bench_Dips/1.jpg" },
  "Mountain climber": { image: "/exercises/Mountain_Climbers/0.jpg", image2: "/exercises/Mountain_Climbers/1.jpg" },
  "Panturrilha em pé (calf raise)": { image: "/exercises/Rocking_Standing_Calf_Raise/0.jpg", image2: "/exercises/Rocking_Standing_Calf_Raise/1.jpg" },
  "Prancha isométrica (plank)": { image: "/exercises/Plank/0.jpg", image2: "/exercises/Plank/1.jpg" },
  "Pular corda": { image: "/exercises/Rope_Jumping/0.jpg", image2: "/exercises/Rope_Jumping/1.jpg" },
  "Puxada frontal (pulley)": { image: "/exercises/Close-Grip_Front_Lat_Pulldown/0.jpg", image2: "/exercises/Close-Grip_Front_Lat_Pulldown/1.jpg" },
  "Puxada supinada": { image: "/exercises/Underhand_Cable_Pulldowns/0.jpg", image2: "/exercises/Underhand_Cable_Pulldowns/1.jpg" },
  "Remada alta (upright row)": { image: "/exercises/Upright_Barbell_Row/0.jpg", image2: "/exercises/Upright_Barbell_Row/1.jpg" },
  "Remada baixa (cabo)": { image: "/exercises/Seated_Cable_Rows/0.jpg", image2: "/exercises/Seated_Cable_Rows/1.jpg" },
  "Remada curvada com barra": { image: "/exercises/Bent_Over_Barbell_Row/0.jpg", image2: "/exercises/Bent_Over_Barbell_Row/1.jpg" },
  "Remada unilateral com halter": { image: "/exercises/One-Arm_Dumbbell_Row/0.jpg", image2: "/exercises/One-Arm_Dumbbell_Row/1.jpg" },
  "Remo (ergômetro)": { image: "/exercises/Rowing_Stationary/0.jpg", image2: "/exercises/Rowing_Stationary/1.jpg" },
  "Rosca alternada com halteres": { image: "/exercises/Alternate_Incline_Dumbbell_Curl/0.jpg", image2: "/exercises/Alternate_Incline_Dumbbell_Curl/1.jpg" },
  "Rosca direta com barra": { image: "/exercises/Barbell_Curl/0.jpg", image2: "/exercises/Barbell_Curl/1.jpg" },
  "Rosca martelo": { image: "/exercises/Alternate_Hammer_Curl/0.jpg", image2: "/exercises/Alternate_Hammer_Curl/1.jpg" },
  "Rosca no cabo": { image: "/exercises/High_Cable_Curls/0.jpg", image2: "/exercises/High_Cable_Curls/1.jpg" },
  "Rosca scott": { image: "/exercises/Cable_Preacher_Curl/0.jpg", image2: "/exercises/Cable_Preacher_Curl/1.jpg" },
  "Stiff (levantamento terra romeno)": { image: "/exercises/Romanian_Deadlift/0.jpg", image2: "/exercises/Romanian_Deadlift/1.jpg" },
  "Supino inclinado com halteres": { image: "/exercises/Incline_Dumbbell_Press/0.jpg", image2: "/exercises/Incline_Dumbbell_Press/1.jpg" },
  "Supino reto com barra": { image: "/exercises/Barbell_Bench_Press_-_Medium_Grip/0.jpg", image2: "/exercises/Barbell_Bench_Press_-_Medium_Grip/1.jpg" },
  "Supino reto com halteres": { image: "/exercises/Dumbbell_Bench_Press/0.jpg", image2: "/exercises/Dumbbell_Bench_Press/1.jpg" },
  "Thruster": { image: "/exercises/Kettlebell_Thruster/0.jpg", image2: "/exercises/Kettlebell_Thruster/1.jpg" },
  "Tríceps coice (kickback)": { image: "/exercises/Tricep_Dumbbell_Kickback/0.jpg", image2: "/exercises/Tricep_Dumbbell_Kickback/1.jpg" },
  "Tríceps francês com halter": { image: "/exercises/Seated_Triceps_Press/0.jpg", image2: "/exercises/Seated_Triceps_Press/1.jpg" },
  "Tríceps pulley (corda)": { image: "/exercises/Reverse_Grip_Triceps_Pushdown/0.jpg", image2: "/exercises/Reverse_Grip_Triceps_Pushdown/1.jpg" },
  "Tríceps testa com barra": { image: "/exercises/Lying_Triceps_Press/0.jpg", image2: "/exercises/Lying_Triceps_Press/1.jpg" },
};
