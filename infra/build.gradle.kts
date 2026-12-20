plugins {
    application
}

group = "fr.musclemap"
version = "0.0.1-SNAPSHOT"
description = "Muscle Map AWS infrastructure (CDK)"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(21)
    }
}

repositories {
    mavenCentral()
}

dependencies {
    implementation("software.amazon.awscdk:aws-cdk-lib:2.271.0")
    implementation("software.constructs:constructs:10.8.1")
    testImplementation(platform("org.junit:junit-bom:6.1.3"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testImplementation("org.assertj:assertj-core:3.27.7")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

application {
    mainClass = "fr.musclemap.infra.MuscleMapInfraApp"
}

tasks.withType<Test> {
    useJUnitPlatform()
}
